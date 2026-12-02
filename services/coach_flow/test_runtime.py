"""Runtime contracts. Run with the service's locked Python environment."""

import json
import unittest
from unittest.mock import patch

import boto3
from botocore.stub import ANY, Stubber

from . import app as runtime
from .catalog import INDEX, build_index


class RuntimeTest(unittest.TestCase):
    def setUp(self):
        self.index = json.loads(INDEX.read_bytes())
        question = "0002-peak-signal-window"
        self.data = {
            "problemId": question,
            "language": "python",
            "catalogVersion": self.index[question]["version"],
            "exampleIndex": 0,
            "outcome": "wrong_answer",
            "actualText": "3",
        }

    def test_published_index_matches_the_runtime_catalog(self):
        self.assertEqual(self.index, build_index())

    def test_rules_read_the_example_on_the_server(self):
        choices, evidence = runtime.select_prompts(self.data)
        self.assertEqual(choices[0], "last-adjacent-pair")
        self.assertEqual(
            evidence,
            {"example": {"input": [[2, -1, 4, 3], 2], "expected": 7}, "reportedOutput": "3"},
        )
        data = dict(self.data, outcome="execution_error")
        del data["actualText"]
        self.assertEqual(runtime.select_prompts(data), (["first-failing-operation"], {}))
        for change in [
            {"catalogVersion": "old"},
            {"exampleIndex": -1},
            {"exampleIndex": True},
            {"code": "draft"},
            {"actualText": "a" * 257},
        ]:
            with self.subTest(change=change), self.assertRaises(ValueError):
                runtime.select_prompts(dict(self.data, **change))

    def test_one_bedrock_converse_can_select_only_an_authored_prompt(self):
        choices, evidence = runtime.select_prompts(self.data)
        client = boto3.client(
            "bedrock-runtime",
            region_name="us-east-1",
            aws_access_key_id="fixture",
            aws_secret_access_key="fixture",
        )
        with Stubber(client) as stub, patch.object(runtime, "model_client", return_value=client):
            for reply, expected in [
                ("boundary-check", "boundary-check"),
                ("Untrusted generated text", choices[0]),
            ]:
                stub.add_response(
                    "converse",
                    {
                        "output": {"message": {"role": "assistant", "content": [{"text": reply}]}},
                        "stopReason": "end_turn",
                        "usage": {"inputTokens": 30, "outputTokens": 4, "totalTokens": 34},
                        "metrics": {"latencyMs": 12},
                    },
                    {
                        "modelId": "test",
                        "system": ANY,
                        "messages": ANY,
                        "inferenceConfig": {"temperature": 0, "maxTokens": 64},
                    },
                )
                self.assertEqual(runtime.select_with_model("test", choices, evidence), expected)
            stub.assert_no_pending_responses()
