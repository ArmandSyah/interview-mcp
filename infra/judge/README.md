# Deploy the Python judge to AWS

One Linux x86-64 task runs the worker. It polls Supabase over HTTPS. Each grading case runs in a fresh WebAssembly guest. The task has no AWS application role. Fargate uses its separate execution role to pull the image, load two operator secrets, and send logs.

The stack uses an existing VPC and existing public subnets. Each subnet must have a default route to an attached internet gateway. The task receives a public IPv4 address for outbound connections. Its security group has no inbound rules. The template creates no load balancer, NAT gateway, or public listener. It limits the service to one task during deployment, so replacement can cause a short interruption.

## Cost in Oregon

At the US West (Oregon) rates on December 2, 2026, 730 hours at 0.5 vCPU and 1 GiB cost $18.02. One public IPv4 address adds $3.65. One Secrets Manager secret adds $0.40. The fixed estimate is **$22.07 per month**. ECR charges $0.10 per GB-month. Logs, network transfer, secret requests, tax, and Supabase charges depend on usage. [Fargate](https://aws.amazon.com/fargate/pricing/) · [Public IPv4](https://aws.amazon.com/vpc/pricing/) · [Secrets Manager](https://aws.amazon.com/secrets-manager/pricing/) · [ECR](https://aws.amazon.com/ecr/pricing/)

The idle worker checks the database every half second and sends a heartbeat about every ten seconds. In 730 hours, this can produce up to 5.26 million queue checks and 263,000 heartbeats. These calls use the Supabase Data API.

## Bootstrap once

1. Sign in with the operator's AWS SSO profile. Confirm the account and region before creating resources.
2. Find an existing VPC and public subnet. Confirm its internet gateway route.
3. Create the private repository `interview-workbench-judge` with immutable tags.
4. Create one Secrets Manager secret named `interview-workbench/judge`. Use the default Secrets Manager encryption key.
5. Set `SUPABASE_SERVICE_ROLE_KEY` and `CODE_RUNS_ENCRYPTION_KEY` inside its JSON value. The second value must match the trusted Edge configuration.
6. Import the tested release image as described below.
7. Deploy the stack. Set the identifiers in the following commands to the operator's values.

```sh
export AWS_PROFILE=workbench-deploy
export AWS_REGION=us-west-2
aws sso login --profile "$AWS_PROFILE"
aws sts get-caller-identity
aws ec2 describe-route-tables --filters "Name=vpc-id,Values=$VPC_ID"
aws ecr create-repository --repository-name interview-workbench-judge \
  --image-tag-mutability IMMUTABLE --image-scanning-configuration scanOnPush=true
# JUDGE_SECRET_FILE is a private file outside the repository, mode 0600.
SECRET_ARN=$(aws secretsmanager create-secret --name interview-workbench/judge \
  --secret-string "file://$JUDGE_SECRET_FILE" --query ARN --output text)
```

If the secret or repository already exists, obtain its ARN or URI and check its configuration. Reuse it. Keep the secret file and its values out of shell history, build logs, and the repository.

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
  --template-file infra/judge/worker.yaml --capabilities CAPABILITY_NAMED_IAM \
  --parameter-overrides Vpc="$VPC_ID" PublicSubnets="$SUBNET_IDS" \
    ImageDigest="$digest" SecretArn="$SECRET_ARN" SupabaseUrl="$SUPABASE_URL"
aws ecs wait services-stable --cluster interview-workbench-judge --services interview-workbench-judge
```

Supply a comma-separated list for `SUBNET_IDS`. Apply the SQL migrations and deploy `code-runs` before starting the worker. Enable hosted execution only after the worker passes its self-test and reports a heartbeat. Verify two real API clients through the [judge smoke test](../../services/code_judge/README.md#verify-the-installation). A fresh task alone does not prove that a candidate can grade code.

### AWS access

The bootstrap operator needs permission to create this stack, ECR repository, secret, ECS resources, log group, security group, and named execution role. AWS may also need to create its ECS service-linked role on the first deployment. A security administrator can perform that one-time operation. The worker execution role can read the specific secret and repository. It can write only its log group. ECS requires `ecr:GetAuthorizationToken` on all resources.

For routine image releases, replace `REGION` and `ACCOUNT` in the [release policy](release-policy.json). Use this policy on the operator's SSO permission set or an existing delivery role. It grants access to the exact repository, task family, and service. Only ECS tasks can receive the judge execution role. Bootstrap privileges and secret read access are unnecessary for routine image releases. [ECS execution roles](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/task_execution_IAM_role.html) · [Authorization reference](https://docs.aws.amazon.com/service-authorization/latest/reference/list_amazonelasticcontainerservice.html)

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

The secret, stored images, and retained logs can still incur charges. To retire this installation permanently, delete its CloudFormation stack after checking the name and account. The stack owns the service, cluster, execution role, log group, and security group. The private ECR repository and secret remain under separate operator control. Review retained image digests and schedule deletion of the secret only after every deployment that uses it has stopped.
