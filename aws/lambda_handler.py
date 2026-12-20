"""AWS Lambda handler for Winter Bot's cloud helper (API Gateway + EventBridge)."""
from __future__ import annotations

import json
from typing import Any

from winter_helper import evaluate_cedar, run_strands, status_info


def handler(event: dict[str, Any], _context: Any) -> dict[str, Any]:
    if event.get("source") == "aws.events":
        return {"statusCode": 200, "body": json.dumps({"eventbridge_tick": True, "status": status_info()})}
    path = event.get("rawPath", "/winter/status")
    raw_body = event.get("body") or "{}"
    body = json.loads(raw_body) if isinstance(raw_body, str) else raw_body
    if path.endswith("/cedar"):
        out = evaluate_cedar(body)
    elif path.endswith("/strands"):
        out = run_strands(body)
    else:
        out = status_info()
    return {"statusCode": 200, "headers": {"Content-Type": "application/json"}, "body": json.dumps(out)}
