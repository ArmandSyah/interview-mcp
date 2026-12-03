"""Render one IAM Identity Center inline policy for the judge deployment account."""

import argparse
import json
import re
from pathlib import Path


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("phase", choices=("bootstrap", "release"))
    parser.add_argument("--account", required=True)
    parser.add_argument("--region", required=True)
    parser.add_argument("--subnet", required=True)
    parser.add_argument("--secret-arn", help="Exact ARN from the foundation stack")
    args = parser.parse_args()
    if not re.fullmatch(r"[0-9]{12}", args.account):
        parser.error("Supply a 12-digit AWS account ID.")
    if not re.fullmatch(r"[a-z]{2}-[a-z]+-[0-9]+", args.region):
        parser.error("Supply a commercial AWS region such as us-west-2.")
    if not re.fullmatch(r"subnet-(?:[0-9a-f]{8}|[0-9a-f]{17})", args.subnet):
        parser.error("Supply the approved public subnet ID.")
    directory = Path(__file__).resolve().parent
    policy = json.loads((directory / "release-policy.json").read_text())
    text = json.dumps(policy)
    if args.phase == "bootstrap":
        expected = (
            f"arn:aws:secretsmanager:{args.region}:{args.account}:secret:interview-workbench/judge-"
        )
        if not re.fullmatch(re.escape(expected) + r"[a-zA-Z0-9]{6}", args.secret_arn or ""):
            parser.error("Supply the judge secret ARN for this AWS account and region.")
        additions = json.loads((directory / "bootstrap-additions.json").read_text())
        policy["Statement"].extend(additions["Statement"])
        text = json.dumps(policy).replace("SECRET_ARN", args.secret_arn)
    text = text.replace("ACCOUNT", args.account).replace("REGION", args.region)
    print(json.dumps(json.loads(text.replace("SUBNET_ID", args.subnet)), indent=2))


if __name__ == "__main__":
    main()
