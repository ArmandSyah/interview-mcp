# Deploy the Python judge to AWS

One Linux x86-64 task runs the worker. It polls Supabase over HTTPS. Each grading case runs in a fresh WebAssembly guest. The task has no AWS application role. Fargate uses its separate execution role to pull the image, load two operator secrets, and send logs.

The stack uses an existing VPC and existing public subnets. Each subnet must have a default route to an attached internet gateway. The task receives a public IPv4 address for outbound connections. Its security group has no inbound rules. The template creates no load balancer, NAT gateway, or public listener. It limits the service to one task during deployment, so replacement can cause a short interruption.

## Cost in Oregon

At the US West (Oregon) rates on December 2, 2026, 730 hours at 0.5 vCPU and 1 GiB cost $18.02. One public IPv4 address adds $3.65. One Secrets Manager secret adds $0.40. The fixed estimate is **$22.07 per month**. ECR charges $0.10 per GB-month. Logs, network transfer, secret requests, tax, and Supabase charges depend on usage. [Fargate](https://aws.amazon.com/fargate/pricing/) · [Public IPv4](https://aws.amazon.com/vpc/pricing/) · [Secrets Manager](https://aws.amazon.com/secrets-manager/pricing/) · [ECR](https://aws.amazon.com/ecr/pricing/)

The idle worker checks the database every half second and sends a heartbeat about every ten seconds. In 730 hours, this can produce up to 5.26 million queue checks and 263,000 heartbeats. These calls use the Supabase Data API.

## Give the deployment operator access

1. An existing AWS account owner runs the **One-time administrator setup** below.
2. The owner creates the single custom permission set `InterviewWorkbenchJudgeDeploy` and assigns it to the operator in the target account.
3. The owner provides the IAM Identity Center start URL and region, AWS account ID, deployment region, approved subnet ID, and foundation outputs.
4. The operator signs in with AWS SSO, uploads the tested image, and starts the judge.
5. After verification, the owner replaces the first-install policy with the release policy in the same permission set.

The operator needs no administrator assignment, long-lived access keys, or AWS Identity Center management rights. The account owner retains control of the execution role and network rules.

## One-time administrator setup

An account owner can run the [CloudShell setup package](cloudshell-bootstrap.zip) to create the foundation and generate the operator policies. Open CloudShell from the existing administrator's AWS console session. Extract the package, then run the preview with the expected account ID. The command accepts 12 digits or three groups of four digits separated by hyphens.

```sh
read -r -p 'Expected AWS account ID: ' ACCOUNT_ID
python3 bootstrap_account.py --account "$ACCOUNT_ID"
python3 bootstrap_account.py --account "$ACCOUNT_ID" --apply
```

The preview checks the active account, subnet capacity, route table, internet gateway, existing foundation, and ECS service-linked role. It prints the proposed changes and estimated secret cost. Apply reuses an existing foundation and role. It writes `judge-bootstrap.json` and `judge-release.json` under `$HOME/interview-workbench-judge/` and prints their full paths. In the CloudShell **Actions → Download file** dialog, use the printed path for `judge-bootstrap.json`. Assign that policy to the operator as described below.

If the default VPC is absent, select another public subnet with `--subnet subnet-ID`. If the account has no network, create a default VPC in Oregon. Open **VPC → Your VPCs → Actions → Create default VPC**, then repeat the preview. [AWS default VPC instructions](https://docs.aws.amazon.com/vpc/latest/userguide/work-with-default-vpc.html#create-default-vpc)

### Manual foundation setup

Use an AWS administrator who can manage IAM roles and security groups in the target account. Select one existing public subnet. Verify that its route table sends IPv4 traffic to an attached internet gateway.

Check for the standard ECS service-linked role. If AWS reports `NoSuchEntity`, create it once. This command runs under the administrator's profile.

```sh
aws iam get-role --role-name AWSServiceRoleForECS --query 'Role.Arn'
# Run only when the previous command reports NoSuchEntity.
aws iam create-service-linked-role --aws-service-name ecs.amazonaws.com
```

Set `AWS_REGION`, `VPC_ID`, and `SUBNET_ID` in the administrator's shell. Check the active account. Then deploy the foundation stack.

```sh
export AWS_REGION=us-west-2
account=$(aws sts get-caller-identity --query Account --output text)
aws ec2 describe-subnets --subnet-ids "$SUBNET_ID" --query 'Subnets[].VpcId'
aws ec2 describe-route-tables --filters "Name=vpc-id,Values=$VPC_ID"
aws cloudformation deploy --stack-name interview-workbench-judge-foundation \
  --template-file infra/judge/foundation.yaml --capabilities CAPABILITY_NAMED_IAM \
  --parameter-overrides Vpc="$VPC_ID"
aws cloudformation describe-stacks --stack-name interview-workbench-judge-foundation \
  --query 'Stacks[0].Outputs' --output table
```

The foundation creates the exact task execution role, an outbound-only security group, a private image repository, an empty judge secret, a log group, and an ECS cluster. It starts no tasks. An empty secret can incur the monthly Secrets Manager charge. The administrator owns the foundation stack. The operator needs its `SecurityGroup` and `SecretArn` outputs. These identifiers contain no secret values.

### Create the operator permission set

Set `SECRET_ARN` to the exact `SecretArn` output. Use the approved subnet ID. Generate one JSON document for each phase.

```sh
python3 infra/judge/render_policy.py bootstrap --account "$account" --region "$AWS_REGION" \
  --subnet "$SUBNET_ID" --secret-arn "$SECRET_ARN" > /tmp/judge-bootstrap.json
python3 infra/judge/render_policy.py release --account "$account" --region "$AWS_REGION" \
  --subnet "$SUBNET_ID" > /tmp/judge-release.json
```

In **IAM Identity Center → Permission sets**, create a custom permission set named `InterviewWorkbenchJudgeDeploy`. Choose a one-hour session and paste the contents of `judge-bootstrap.json` as its inline policy. Assign the operator or operator group to that permission set **in the target AWS account only**. The operator signs in through AWS SSO. After initial verification, replace the inline policy with `judge-release.json` and reprovision the permission set for that account. [Create a custom permission set](https://docs.aws.amazon.com/singlesignon/latest/userguide/howtocreatepermissionset.html)

The first policy permits uploading the judge image, setting the single secret, deploying the worker stack, reviewing its changes, and rolling it back. CloudFormation uses the caller's temporary credentials. The worker stack must use its own dedicated name and have no associated CloudFormation service role. Only the administrator can edit the execution role and security group. The operator can pass only the fixed judge execution role, and only to ECS tasks.

The release policy permits image upload, task registration, and updates to the named service. The approved task size is 512 CPU units and 1,024 MiB. Both policies limit network changes to the approved subnet. ECS has no IAM condition key for a security group ID or desired task count. A trusted deployer can still change the service's security groups within that subnet and scale the named service when it supplies an authorized task revision. A deployer can publish container code that reads the secrets injected into it. Assign this permission set only to trusted production operators. [ECS authorization](https://docs.aws.amazon.com/service-authorization/latest/reference/list_amazonelasticcontainerservice.html) · [CloudFormation authorization](https://docs.aws.amazon.com/service-authorization/latest/reference/list_awscloudformation.html)

### Initialize the judge secret

Use the IAM Identity Center start URL and region supplied by the owner. Select the target account and `InterviewWorkbenchJudgeDeploy` permission set. Set `SECRET_ARN` to the `SecretArn` foundation output.

```sh
aws configure sso --profile workbench-deploy
export AWS_PROFILE=workbench-deploy
export AWS_REGION=us-west-2
aws sts get-caller-identity
# Use a mode-0600 file outside the checkout. Its values must match the production project.
aws secretsmanager put-secret-value --secret-id "$SECRET_ARN" \
  --secret-string "file://$JUDGE_SECRET_FILE" --query VersionId
```

The private JSON file contains `SUPABASE_SERVICE_ROLE_KEY` and `CODE_RUNS_ENCRYPTION_KEY`. The second value must match the code-runs Edge Function. Set the value once for a new installation. A later rotation requires coordination with Supabase and replacement of running tasks.

### Transfer the verified image

Select a successful **Python judge image** workflow on `main`. Use its run ID and full head SHA. The artifact expires after two days. Dispatch the workflow on `main` if a new artifact is necessary. Only import an artifact from the trusted repository and release commit.

```sh
repo=ArmandSyah/interview-mcp
gh run view "$RUN_ID" --repo "$repo" --json headBranch,headSha,conclusion
gh run download "$RUN_ID" --repo "$repo" --name python-judge-linux-amd64 --dir "$ARTIFACT_DIR"
docker load --input "$ARTIFACT_DIR/iw-python-judge.tar.gz"
account=$(aws sts get-caller-identity --query Account --output text)
registry="$account.dkr.ecr.$AWS_REGION.amazonaws.com"
image="$registry/interview-workbench-judge"
tag="sha-$COMMIT_SHA"
aws ecr get-login-password | docker login --username AWS --password-stdin "$registry"
docker tag "ghcr.io/armandsyah/interview-mcp-judge:$tag" "$image:$tag"
docker push "$image:$tag"
docker logout "$registry"
digest=$(aws ecr describe-images --repository-name interview-workbench-judge \
  --image-ids imageTag="$tag" --query 'imageDetails[0].imageDigest' --output text)
```

When the immutable ECR tag already exists, compare its image digest to the previously recorded release digest before using it.

### Start the worker

```sh
aws cloudformation deploy --stack-name interview-workbench-judge \
  --template-file infra/judge/worker.yaml \
  --parameter-overrides SecurityGroup="$SECURITY_GROUP_ID" PublicSubnets="$SUBNET_ID" \
    ImageDigest="$digest" SecretArn="$SECRET_ARN" SupabaseUrl="$SUPABASE_URL"
aws ecs wait services-stable --cluster interview-workbench-judge --services interview-workbench-judge
```

Set `SECURITY_GROUP_ID` to the foundation output named `SecurityGroup`. Apply the SQL migrations and deploy `code-runs` before starting the worker. Enable hosted execution only after the worker passes its self-test and reports a heartbeat. Verify two real API clients through the [judge smoke test](../../services/code_judge/README.md#verify-the-installation). A fresh task alone does not prove that a candidate can grade code.

### Release another image

The operator can release a new image by copying the active task definition and replacing its image digest. Keep its existing roles, secret references, CPU, memory, and network settings. Register the new revision, update the named service, and wait for stability. Retain the previous working digest for rollback. The bootstrap operator should supply the current digest on later CloudFormation updates.

The following release commands use the image URI and digest obtained from ECR above.

```sh
cluster=interview-workbench-judge
service=interview-workbench-judge
active=$(aws ecs describe-services --cluster "$cluster" --services "$service" \
  --query 'services[0].taskDefinition' --output text)
definition=$(mktemp)
aws ecs describe-task-definition --task-definition "$active" --query \
  'taskDefinition.{family:family,executionRoleArn:executionRoleArn,networkMode:networkMode,containerDefinitions:containerDefinitions,requiresCompatibilities:requiresCompatibilities,runtimePlatform:runtimePlatform,cpu:cpu,memory:memory}' \
  --output json > "$definition"
python3 - "$definition" "$image@$digest" <<'PYTHON'
import json
import re
import sys
from pathlib import Path

path, image = Path(sys.argv[1]), sys.argv[2]
task = json.loads(path.read_text())
assert task["family"] == "interview-workbench-judge"
assert [c["name"] for c in task["containerDefinitions"]] == ["judge"]
assert re.fullmatch(r"[0-9]{12}\.dkr\.ecr\.[a-z0-9-]+\.amazonaws\.com/interview-workbench-judge@sha256:[0-9a-f]{64}", image)
task["containerDefinitions"][0]["image"] = image
path.write_text(json.dumps(task))
PYTHON
revision=$(aws ecs register-task-definition --cli-input-json "file://$definition" \
  --query 'taskDefinition.taskDefinitionArn' --output text)
aws ecs update-service --cluster "$cluster" --service "$service" --task-definition "$revision" \
  --query 'service.taskDefinition' --output text
aws ecs wait services-stable --cluster "$cluster" --services "$service"
```

## Pause or remove

1. Set `CODE_RUNS_ENABLED=false` on the Supabase function to stop new admissions.
2. Wait for active leases to finish. Check the status of outstanding jobs before stopping the worker.
3. Scale the service to zero with the bootstrap operator. Fargate releases the running task and IPv4 address.

```sh
aws ecs update-service --cluster interview-workbench-judge --service interview-workbench-judge \
  --desired-count 0 --query 'service.desiredCount' --output text
aws ecs wait services-stable --cluster interview-workbench-judge --services interview-workbench-judge
```

The secret, stored images, and retained logs can still incur charges. To retire this installation permanently, delete its CloudFormation stack after checking the name and account. The worker stack removes the service and retains its task definitions. AWS requires account-wide deregistration permission for task definitions. The policies omit that permission. Retained definitions do not run or incur compute charges. An administrator can deregister reviewed revisions during cleanup. The administrator owns the separate foundation stack. Its repository and secret have retention policies and can incur charges after stack deletion. Review retained images and schedule secret deletion after every deployment that uses them has stopped.
