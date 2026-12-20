#!/usr/bin/env python3
"""Winter Bot — Official AWS Open-Source Helper (AWS Strands Agents + AWS Cedar + Boto3).
Called by the Winter Bot Node sidecar (showcase/tauri/sidecar/winter-aws.mjs) or AWS Lambda.

Modes:
  python3 aws/winter_helper.py --status
  python3 aws/winter_helper.py --cedar '{"actor":"ritesh","role":"volunteer","action":"claim_blanket_bundle","resource":"BND-101","verified":true,"quantity":15}'
  python3 aws/winter_helper.py --strands '{"prompt":"Check Kanpur winter fog train risk"}'
"""
from __future__ import annotations

import json
import os
import sys
from pathlib import Path
from typing import Any

POLICY_FILE = Path(__file__).resolve().parent / "policies" / "winter_bot.cedar"


def sanitize_id(raw: str, default: str = "guest") -> str:
    cleaned = "".join(ch for ch in str(raw or "") if ch.isalnum() or ch in ("_", "-"))
    return cleaned or default


def evaluate_cedar(payload: dict[str, Any]) -> dict[str, Any]:
    import cedarpy

    actor = sanitize_id(payload.get("actor", "ritesh"), "ritesh")
    role = str(payload.get("role", "volunteer"))
    action = sanitize_id(payload.get("action", "fog_rail_rescue"), "fog_rail_rescue")
    resource = sanitize_id(payload.get("resource", "winter_hub"), "winter_hub")
    verified = bool(payload.get("verified", True))
    quantity = int(payload.get("quantity", 1))

    principal_uid = f'WinterBot::User::"{actor}"'
    action_uid = f'WinterBot::Action::"{action}"'
    resource_uid = f'WinterBot::Resource::"{resource}"'

    res = cedarpy.is_authorized(
        request={
            "principal": principal_uid,
            "action": action_uid,
            "resource": resource_uid,
            "context": {"role": role, "verified": verified, "quantity": quantity},
        },
        policies=POLICY_FILE.read_text(encoding="utf-8"),
        entities=[],
    )
    allowed = bool(res.allowed)
    policies = [str(p) for p in getattr(res.diagnostics, "reason", [])]
    if allowed:
        reason = f"AWS Cedar ALLOW ({', '.join(policies) or 'policy0'}): {role} '{actor}' authorized for {action}."
    elif action == "purge_shelter_ledger":
        reason = "AWS Cedar FORBID: Destructive shelter ledger purge is permanently blocked."
    elif not verified:
        reason = f"AWS Cedar FORBID: Actor '{actor}' is unverified for winter shelter dispatch."
    elif action == "claim_blanket_bundle" and quantity > 60:
        reason = f"AWS Cedar FORBID: Single pickup ({quantity} units) exceeds the 60-unit anti-hoarding cap."
    elif action == "update_shelter_target" and role != "coordinator":
        reason = f"AWS Cedar DENY: Role '{role}' cannot modify shelter targets (coordinator required)."
    else:
        reason = f"AWS Cedar DENY: Action '{action}' denied for role '{role}'."

    return {
        "ok": True,
        "engine": "AWS Cedar (cedarpy native Rust FFI)",
        "allowed": allowed,
        "decision": "ALLOW" if allowed else "DENY",
        "principal": principal_uid,
        "action": action_uid,
        "resource": resource_uid,
        "policies": policies,
        "reason": reason,
    }


def run_strands(payload: dict[str, Any]) -> dict[str, Any]:
    from strands import Agent, tool

    @tool
    def check_winter_policy(action: str = "claim_blanket_bundle", quantity: int = 15, role: str = "volunteer") -> dict[str, Any]:
        """Verify a winter action against AWS Cedar policies."""
        return evaluate_cedar({"actor": "winter_bot", "role": role, "action": action, "quantity": quantity, "verified": True})

    prompt = str(payload.get("prompt", "Verify winter blanket dispatch for 15 units")).strip()
    deepseek_key = os.environ.get("DEEPSEEK_API_KEY", "").strip()
    bedrock_model = os.environ.get("AWS_BEDROCK_MODEL", "").strip()

    if deepseek_key:
        from strands.models.openai import OpenAIModel

        model = OpenAIModel(
            client_args={"api_key": deepseek_key, "base_url": "https://api.deepseek.com/v1"},
            model_id="deepseek-chat",
            params={"max_tokens": 350, "temperature": 0.2},
        )
        agent = Agent(model=model, tools=[check_winter_policy], system_prompt="You are Winter Bot's AWS Strands helper. Be concise.")
        reply = str(agent(prompt)).strip()
        return {"ok": True, "engine": "AWS Strands Agents + DeepSeek", "reply": reply}

    if bedrock_model:
        from strands.models.bedrock import BedrockModel

        model = BedrockModel(model_id=bedrock_model, region_name=os.environ.get("AWS_REGION", "ap-south-1"))
        agent = Agent(model=model, tools=[check_winter_policy], system_prompt="You are Winter Bot's AWS Strands helper. Be concise.")
        reply = str(agent(prompt)).strip()
        return {"ok": True, "engine": f"AWS Strands Agents + Amazon Bedrock ({bedrock_model})", "reply": reply}

    verdict = check_winter_policy(action="claim_blanket_bundle", quantity=15, role="volunteer")
    return {
        "ok": True,
        "engine": "AWS Strands Agents SDK v1.70 (Local @tool Runtime)",
        "registered_tools": [check_winter_policy.tool_name],
        "cedar": verdict,
        "reply": f"Strands @tool executed locally. {verdict['reason']}",
    }


def status_info() -> dict[str, Any]:
    has_strands = False
    has_cedar = False
    has_boto3 = False
    try:
        import strands  # noqa: F401
        has_strands = True
    except Exception:
        pass
    try:
        import cedarpy  # noqa: F401
        has_cedar = True
    except Exception:
        pass
    try:
        import boto3  # noqa: F401
        has_boto3 = True
    except Exception:
        pass
    return {
        "ok": True,
        "strands_agents": has_strands,
        "aws_cedar": has_cedar,
        "boto3_dynamodb": has_boto3,
        "policy_file": str(POLICY_FILE.name),
        "sam_template": "aws/template.yaml",
    }


def main() -> None:
    args = sys.argv[1:]
    if not args or args[0] == "--status":
        print(json.dumps(status_info()))
        return
    if args[0] == "--cedar":
        payload = json.loads(args[1]) if len(args) > 1 else {}
        print(json.dumps(evaluate_cedar(payload)))
        return
    if args[0] == "--strands":
        payload = json.loads(args[1]) if len(args) > 1 else {}
        print(json.dumps(run_strands(payload)))
        return
    print(json.dumps({"ok": False, "error": f"Unknown flag {args[0]}"}))
    sys.exit(1)


if __name__ == "__main__":
    main()
