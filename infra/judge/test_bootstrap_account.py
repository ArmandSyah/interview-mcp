"""Check the CloudShell bootstrap with AWS responses and no cloud credentials."""

import io
import json
import subprocess
import sys
import tempfile
import unittest
from argparse import Namespace
from contextlib import ExitStack, redirect_stdout
from pathlib import Path
from unittest.mock import patch
from zipfile import ZipFile

import bootstrap_account as b

ACCOUNT = "111122223333"
VPC = "vpc-11111111"
SUBNET = "subnet-11111111"
SECRET = f"arn:aws:secretsmanager:us-west-2:{ACCOUNT}:secret:interview-workbench/judge-a1b2c3"


class FakeAWS:
    def __init__(self):
        self.vpcs = [{"VpcId": VPC, "State": "available"}]
        self.table = {
            "RouteTableId": "rtb-11111111",
            "Associations": [{"Main": True}],
            "Routes": [
                {
                    "DestinationCidrBlock": "0.0.0.0/0",
                    "GatewayId": "igw-11111111",
                    "State": "active",
                },
            ],
        }
        self.stack = None
        self.role = None
        self.writes = []

    def __call__(self, service, operation, *args, missing=None):
        if (service, operation) == ("sts", "get-caller-identity"):
            result = {"Account": ACCOUNT, "Arn": f"arn:aws:sts::{ACCOUNT}:assumed-role/Owner/owner"}
        elif operation == "describe-vpcs":
            result = {"Vpcs": self.vpcs}
        elif operation == "describe-subnets":
            result = {
                "Subnets": [
                    {
                        "State": "available",
                        "DefaultForAz": True,
                        "AvailableIpAddressCount": 99,
                        "SubnetId": SUBNET,
                        "AvailabilityZone": "us-west-2a",
                        "VpcId": VPC,
                    }
                ]
            }
        elif operation == "describe-route-tables":
            result = {"RouteTables": [self.table]}
        elif operation == "describe-internet-gateways":
            result = {
                "InternetGateways": [
                    {
                        "InternetGatewayId": "igw-11111111",
                        "Attachments": [{"VpcId": VPC, "State": "available"}],
                    }
                ]
            }
        elif operation == "describe-stacks":
            if self.stack is None:
                assert missing
                return None
            result = {"Stacks": [self.stack]}
        elif operation == "get-role":
            if self.role is None:
                assert missing
                return None
            result = {"Role": self.role}
        elif operation == "create-service-linked-role":
            self.writes.append(operation)
            assert args == ("--aws-service-name", "ecs.amazonaws.com")
            self.role = {
                "Arn": f"arn:aws:iam::{ACCOUNT}:role/aws-service-role/"
                "ecs.amazonaws.com/AWSServiceRoleForECS"
            }
            result = {"Role": self.role}
        elif operation == "deploy":
            self.writes.append(operation)
            assert args[args.index("--stack-name") + 1] == b.STACK
            assert args[args.index("--template-file") + 1] == str(b.HERE / "foundation.yaml")
            self.stack = {
                "StackId": f"arn:aws:cloudformation:us-west-2:{ACCOUNT}:stack/{b.STACK}/id",
                "StackStatus": "CREATE_COMPLETE",
                "Description": b.DESCRIPTION,
                "Parameters": [{"ParameterKey": "Vpc", "ParameterValue": VPC}],
                "Outputs": [
                    {"OutputKey": k, "OutputValue": v}
                    for k, v in {
                        "SecretArn": SECRET,
                        "SecurityGroup": "sg-11111111",
                        "ExecutionRole": f"arn:aws:iam::{ACCOUNT}:role/"
                        "InterviewWorkbenchJudgeExecution",
                    }.items()
                ],
            }
            result = {}
        else:
            raise AssertionError((service, operation, args))
        return json.dumps(result)


class BootstrapTest(unittest.TestCase):
    def setUp(self):
        self.aws = FakeAWS()
        self.args = Namespace(account=ACCOUNT, subnet=None, apply=False)
        self.contexts = ExitStack()
        self.addCleanup(self.contexts.close)
        self.tmp = self.contexts.enter_context(tempfile.TemporaryDirectory())
        self.contexts.enter_context(patch.object(b, "aws", self.aws))
        self.contexts.enter_context(patch.object(Path, "home", return_value=Path(self.tmp)))
        self.contexts.enter_context(redirect_stdout(io.StringIO()))

    def test_preview_has_no_writes_or_local_policy(self):
        b.setup(self.args)
        self.assertEqual(self.aws.writes, [])
        self.assertEqual(list(Path(self.tmp).iterdir()), [])

    def test_download_matches_the_reviewed_source_files(self):
        names = {
            "bootstrap_account.py",
            "bootstrap-additions.json",
            "foundation.yaml",
            "release-policy.json",
            "render_policy.py",
        }
        with ZipFile(b.HERE / "cloudshell-bootstrap.zip") as bundle:
            self.assertEqual(set(bundle.namelist()), names)
            for name in names:
                self.assertEqual(bundle.read(name), (b.HERE / name).read_bytes(), name)

    def test_first_apply_and_repeat_have_exact_effects(self):
        self.args.apply = True
        b.setup(self.args)
        self.assertEqual(self.aws.writes, ["create-service-linked-role", "deploy"])
        directory = Path(self.tmp) / "interview-workbench-judge"
        bootstrap = json.loads((directory / "judge-bootstrap.json").read_text())
        resource = next(
            s["Resource"]
            for s in bootstrap["Statement"]
            if s["Sid"] == "WriteOnlyTheJudgeConfiguration"
        )
        self.assertEqual(resource, SECRET)
        initial = (directory / "judge-release.json").read_bytes()
        self.aws.writes.clear()
        b.setup(self.args)
        self.assertEqual(self.aws.writes, [])
        self.assertEqual(initial, (directory / "judge-release.json").read_bytes())

    def test_wrong_account_cannot_write(self):
        self.args.account, self.args.apply = "444455556666", True
        with self.assertRaisesRegex(b.SetupError, "Expected"):
            b.setup(self.args)
        self.assertEqual(self.aws.writes, [])

    def test_cli_accepts_only_the_expected_account_after_normalization(self):
        for value in (ACCOUNT, "1111-2222-3333", "  1111-2222-3333\t", " 111122223333 "):
            with (
                self.subTest(value=value),
                patch.object(sys, "argv", ["bootstrap_account.py", "--account", value]),
            ):
                b.main()
        self.assertEqual(self.aws.writes, [])
        with patch.object(
            sys, "argv", ["bootstrap_account.py", "--account", "4444-5555-6666", "--apply"]
        ):
            with (
                self.assertRaisesRegex(SystemExit, "1"),
                patch("sys.stderr", io.StringIO()) as output,
            ):
                b.main()
            self.assertIn("Expected 444455556666", output.getvalue())
        self.assertEqual(self.aws.writes, [])

    def test_cli_rejects_other_account_formats_before_aws(self):
        for value in (
            "",
            "123",
            "111-12222-33333",
            "1111 2222 3333",
            "1111-22223333",
            "\N{FULLWIDTH DIGIT ONE}" * 12,
        ):
            with self.subTest(value=value):
                command = [sys.executable, str(b.HERE / "bootstrap_account.py"), "--account", value]
                result = subprocess.run(command, capture_output=True, text=True)
                self.assertEqual(result.returncode, 2)
                self.assertIn("111122223333 or 1111-2222-3333", result.stderr)

    def test_no_default_vpc_cannot_write(self):
        self.aws.vpcs, self.args.apply = [], True
        with self.assertRaisesRegex(b.SetupError, "no available default VPC"):
            b.setup(self.args)
        self.assertEqual(self.aws.writes, [])

    def test_private_subnet_cannot_write(self):
        self.aws.table["Routes"] = [
            {"DestinationCidrBlock": "0.0.0.0/0", "NatGatewayId": "nat-private", "State": "active"}
        ]
        self.args.apply = True
        with self.assertRaisesRegex(b.SetupError, "No eligible subnet"):
            b.setup(self.args)
        self.assertEqual(self.aws.writes, [])

    def test_explicit_public_subnet_works_without_a_default_vpc(self):
        self.aws.vpcs, self.args.subnet, self.args.apply = [], SUBNET, True
        b.setup(self.args)
        self.assertEqual(self.aws.writes, ["create-service-linked-role", "deploy"])

    def test_refuses_an_unrelated_stack(self):
        self.args.apply = True
        b.setup(self.args)
        self.aws.stack["Description"] = "Different application"
        self.aws.writes.clear()
        with self.assertRaisesRegex(b.SetupError, "different foundation"):
            b.setup(self.args)
        self.assertEqual(self.aws.writes, [])


if __name__ == "__main__":
    unittest.main()
