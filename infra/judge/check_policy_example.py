"""Verify that the Oregon example and the policy renderer grant identical access."""

import json
import subprocess
import sys
from pathlib import Path

directory = Path(__file__).resolve().parent
account = "111122223333"
subnet = "subnet-0123456789abcdef0"
secret = f"arn:aws:secretsmanager:us-west-2:{account}:secret:interview-workbench/judge-a1b2c3"
example = (directory / "first-install-us-west-2.json").read_text()
example = example.replace("<AWS_ACCOUNT_ID>", account).replace("<SUBNET_ID>", subnet)
example = example.replace("<FULL_JUDGE_SECRET_ARN>", secret)
actual = subprocess.check_output(
    [
        sys.executable,
        str(directory / "render_policy.py"),
        "bootstrap",
        "--account",
        account,
        "--region",
        "us-west-2",
        "--subnet",
        subnet,
        "--secret-arn",
        secret,
    ]
)
if json.loads(example) != json.loads(actual):
    raise SystemExit("Update first-install-us-west-2.json to match the policy renderer.")
