"""Tom CRM Agenda tools for an AG LABS managed agent.

Thin client of the CRM's MCP endpoint (/api/aglabs/mcp): the tool list and
the rules (working hours, notice, the customer of the conversation) live in
the CRM. Configured by env: TOMCRM_MCP_URL and TOMCRM_MCP_KEY.
"""
import json
import os
import urllib.request
import asyncio

TOOLSET = "tomcrm_agenda"
_TIMEOUT = 25


_PROFILE_HOME = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


def _env(name):
    """The profile's own .env wins: the key belongs to this profile only."""
    try:
        with open(os.path.join(_PROFILE_HOME, ".env"), encoding="utf-8") as fh:
            for line in fh:
                if line.startswith(name + "="):
                    return line.split("=", 1)[1].strip()
    except OSError:
        pass
    return os.environ.get(name, "").strip()


def _rpc(method, params, call_id=1):
    url, key = _env("TOMCRM_MCP_URL"), _env("TOMCRM_MCP_KEY")
    if not url or not key:
        raise RuntimeError("Agenda do Tom CRM não configurada")
    body = json.dumps({"jsonrpc": "2.0", "id": call_id, "method": method, "params": params}).encode()
    req = urllib.request.Request(url, data=body, method="POST", headers={
        "Content-Type": "application/json", "Accept": "application/json", "Authorization": "Bearer " + key,
        # Cloudflare (production CRM) blocks the default Python-urllib agent.
        "User-Agent": "tomcrm-agenda/1.0 (AG LABS Hermes plugin)"})
    with urllib.request.urlopen(req, timeout=_TIMEOUT) as resp:
        return json.loads(resp.read().decode())


def _schemas():
    # Same definitions the CRM serves (tools/list); bundled so startup never depends on the network.
    with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "tools.json"), encoding="utf-8") as fh:
        return json.load(fh)


def _make_handler(name):
    def call(args):
        try:
            data = _rpc("tools/call", {"name": name, "arguments": args or {}})
        except Exception:  # noqa: BLE001 - the agent gets a plain message, never a trace
            return "A Agenda está indisponível agora. Passe a conversa para a equipe."
        if "error" in data:
            return "Erro na Agenda: " + str(data["error"].get("message", ""))
        result = data.get("result", {})
        text = "\n".join(c.get("text", "") for c in result.get("content", []) if c.get("type") == "text")
        return ("ERRO: " + text) if result.get("isError") else text

    async def handler(args, **kwargs):
        return await asyncio.to_thread(call, args)
    return handler


def register(ctx):
    for tool in _schemas():
        name = tool["name"]
        ctx.register_tool(
            name=name, toolset=TOOLSET, is_async=True,
            schema={"name": name, "description": tool.get("description", ""), "parameters": tool["inputSchema"]},
            handler=_make_handler(name),
            description=tool.get("description", ""),
        )
