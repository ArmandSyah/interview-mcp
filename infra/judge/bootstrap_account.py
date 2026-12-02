"""Prepare the judge foundation from an authenticated AWS account owner's CloudShell."""

import argparse
import json
import re
import subprocess
import sys
import tempfile
from pathlib import Path

REGION = "us-west-2"
STACK = "interview-workbench-judge-foundation"
DESCRIPTION = (
    "Administrator-owned permissions and persistent resources for the Interview Workbench judge."
)
HERE = Path(__file__).resolve().parent


class SetupError(Exception):
    pass


def aws(*args, missing=None):
    command = ["aws", "--region", REGION, "--no-cli-pager", *args]
    result = subprocess.run(command, capture_output=True, text=True, check=False)
    if result.returncode:
        if missing and re.search(missing, result.stderr):
            return None
        raise SetupError(result.stderr.strip() or f"AWS command failed: {args[0]} {args[1]}")
    return result.stdout


def read(*args, missing=None):
    output = aws(*args, "--output", "json", missing=missing)
    return None if output is None else json.loads(output)


def select_subnet(requested):
    if requested:
        subnets = read("ec2", "describe-subnets", "--subnet-ids", requested)["Subnets"]
        if not subnets:
            raise SetupError("AWS did not return the requested subnet.")
        vpc = subnets[0]["VpcId"]
    else:
        vpcs = read("ec2", "describe-vpcs", "--filters", "Name=is-default,Values=true")["Vpcs"]
        available = [v for v in vpcs if v["State"] == "available"]
        if len(available) != 1:
            raise SetupError(
                "Oregon has no available default VPC. Supply an existing public subnet with "
                "--subnet subnet-ID. If the account has no network, open the Oregon VPC "
                "console → Your VPCs → Actions → Create default VPC. Then repeat the preview. "
                "AWS instructions: https://docs.aws.amazon.com/vpc/latest/userguide/"
                "work-with-default-vpc.html#create-default-vpc. This command creates no network."
            )
        vpc = available[0]["VpcId"]
        subnets = read("ec2", "describe-subnets", "--filters", f"Name=vpc-id,Values={vpc}")[
            "Subnets"
        ]
        subnets = [s for s in subnets if s.get("DefaultForAz")]
    tables = read("ec2", "describe-route-tables", "--filters", f"Name=vpc-id,Values={vpc}")[
        "RouteTables"
    ]
    gateways = read(
        "ec2", "describe-internet-gateways", "--filters", f"Name=attachment.vpc-id,Values={vpc}"
    )["InternetGateways"]
    attached = {
        g["InternetGatewayId"]
        for g in gateways
        if any(
            a["VpcId"] == vpc and a["State"] in {"attached", "available"} for a in g["Attachments"]
        )
    }
    main = next((t for t in tables if any(a.get("Main") for a in t["Associations"])), {})
    for subnet in sorted(subnets, key=lambda s: (s["AvailabilityZone"], s["SubnetId"])):
        if subnet["State"] != "available" or subnet["AvailableIpAddressCount"] < 1:
            continue
        table = next(
            (
                t
                for t in tables
                if any(a.get("SubnetId") == subnet["SubnetId"] for a in t["Associations"])
            ),
            main,
        )
        if any(
            route.get("DestinationCidrBlock") == "0.0.0.0/0"
            and route.get("State") == "active"
            and route.get("GatewayId") in attached
            for route in table.get("Routes", [])
        ):
            return vpc, subnet["SubnetId"]
    raise SetupError(
        "No eligible subnet has a free IPv4 address and an active default route to an attached "
        "internet gateway. Supply an existing public subnet with --subnet subnet-ID. "
        "If default subnets were deleted, the account owner can restore a default subnet and "
        "verify its routes: https://docs.aws.amazon.com/vpc/latest/userguide/"
        "work-with-default-vpc.html#create-default-subnet. This command creates no network."
    )


def find_foundation(account, vpc):
    info = read(
        "cloudformation",
        "describe-stacks",
        "--stack-name",
        STACK,
        missing=rf"\(ValidationError\).*Stack with id {STACK} does not exist",
    )
    if info is None:
        return None
    stack = info["Stacks"][0]
    expected = f"arn:aws:cloudformation:{REGION}:{account}:stack/{STACK}/"
    if (
        not stack["StackId"].startswith(expected)
        or stack.get("Description") != DESCRIPTION
        or stack.get("RoleARN")
    ):
        raise SetupError(
            "The existing stack name belongs to a different foundation. "
            "Review it before any changes."
        )
    parameters = {p["ParameterKey"]: p["ParameterValue"] for p in stack["Parameters"]}
    if parameters.get("Vpc") != vpc:
        raise SetupError(
            "The existing foundation uses a different VPC. Select a public subnet in its VPC."
        )
    if stack["StackStatus"] not in {
        "CREATE_COMPLETE",
        "UPDATE_COMPLETE",
        "UPDATE_ROLLBACK_COMPLETE",
    }:
        raise SetupError(
            f"The foundation is in {stack['StackStatus']}. Check its events before retrying."
        )
    return stack


def setup(args):
    identity = read("sts", "get-caller-identity")
    if identity["Account"] != args.account:
        raise SetupError(
            f"The active AWS account is {identity['Account']}. Expected {args.account}."
        )
    if identity["Arn"].endswith(":root"):
        print(
            "This is the AWS account root session. "
            "AWS recommends a human administrator role for routine work."
        )
    vpc, subnet = select_subnet(args.subnet)
    foundation = find_foundation(args.account, vpc)
    role = read(
        "iam", "get-role", "--role-name", "AWSServiceRoleForECS", missing=r"\(NoSuchEntity\)"
    )
    linked_arn = (
        f"arn:aws:iam::{args.account}:role/aws-service-role/ecs.amazonaws.com/AWSServiceRoleForECS"
    )
    if role and role["Role"]["Arn"] != linked_arn:
        raise SetupError(
            "The existing AWSServiceRoleForECS role has an unexpected ARN. "
            "Review it before changes."
        )
    print(f"Account {args.account} | Region {REGION} | VPC {vpc} | Public subnet {subnet}")
    print(
        f"Foundation: {'reuse existing stack' if foundation else 'create one stack'}. "
        f"ECS service-linked role: {'exists' if role else 'create once'}."
    )
    print(
        "The foundation includes one Secrets Manager secret, about $0.40/month in Oregon, "
        "even when empty. This command starts zero Fargate tasks."
    )
    if not args.apply:
        print("Preview complete. To apply the displayed changes, repeat the command with --apply.")
        return
    if not role:
        aws("iam", "create-service-linked-role", "--aws-service-name", "ecs.amazonaws.com")
    if not foundation:
        aws(
            "cloudformation",
            "deploy",
            "--stack-name",
            STACK,
            "--template-file",
            str(HERE / "foundation.yaml"),
            "--capabilities",
            "CAPABILITY_NAMED_IAM",
            "--parameter-overrides",
            f"Vpc={vpc}",
            "--no-fail-on-empty-changeset",
        )
        foundation = find_foundation(args.account, vpc)
    if foundation is None:
        raise SetupError("AWS did not return the new foundation stack.")
    values = {o["OutputKey"]: o["OutputValue"] for o in foundation["Outputs"]}
    role_arn = f"arn:aws:iam::{args.account}:role/InterviewWorkbenchJudgeExecution"
    if values.get("ExecutionRole") != role_arn or not re.fullmatch(
        r"sg-(?:[0-9a-f]{8}|[0-9a-f]{17})", values.get("SecurityGroup", "")
    ):
        raise SetupError(
            "The foundation returned unexpected resource identifiers. Review its outputs."
        )
    directory = Path.home() / "interview-workbench-judge"
    directory.mkdir(mode=0o700, exist_ok=True)
    for phase in ["bootstrap", "release"]:
        command = [
            sys.executable,
            str(HERE / "render_policy.py"),
            phase,
            "--account",
            args.account,
            "--region",
            REGION,
            "--subnet",
            subnet,
        ]
        if phase == "bootstrap":
            command.extend(["--secret-arn", values["SecretArn"]])
        policy = subprocess.check_output(command, text=True)
        file = directory / f"judge-{phase}.json"
        with tempfile.NamedTemporaryFile(mode="w", dir=directory, delete=False) as output:
            output.write(policy)
        Path(output.name).replace(file)
        print(f"{phase.capitalize()} inline policy: {file}")
    print(
        f"Operator handoff: SecurityGroup={values['SecurityGroup']} "
        f"SecretArn={values['SecretArn']} Subnet={subnet} Region={REGION}"
    )
    print(
        "Use the bootstrap JSON for the InterviewWorkbenchJudgeDeploy permission set. "
        "This command did not start a worker."
    )


def account_id(value):
    value = value.strip()
    if re.fullmatch(r"[0-9]{12}|[0-9]{4}-[0-9]{4}-[0-9]{4}", value):
        return value.replace("-", "")
    raise argparse.ArgumentTypeError(
        "Enter the 12-digit AWS account ID as 111122223333 or 1111-2222-3333."
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--account",
        required=True,
        type=account_id,
        help="Expected AWS account ID, with or without display hyphens",
    )
    parser.add_argument("--subnet", help="An existing public subnet in Oregon")
    parser.add_argument("--apply", action="store_true", help="Create missing foundation resources")
    args = parser.parse_args()
    if args.subnet and not re.fullmatch(r"subnet-(?:[0-9a-f]{8}|[0-9a-f]{17})", args.subnet):
        parser.error("Supply an AWS subnet ID.")
    try:
        setup(args)
    except (SetupError, OSError, subprocess.CalledProcessError) as error:
        parser.exit(1, f"{error}\n")


if __name__ == "__main__":
    main()
