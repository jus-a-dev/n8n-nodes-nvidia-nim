# n8n-nodes-nvidia-nim-chat-model

[![CI](https://github.com/jus-a-dev/n8n-nodes-nvidia-nim/actions/workflows/ci.yml/badge.svg)](https://github.com/jus-a-dev/n8n-nodes-nvidia-nim/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/n8n-nodes-nvidia-nim-chat-model)](https://www.npmjs.com/package/n8n-nodes-nvidia-nim-chat-model)

An [n8n](https://n8n.io/) community node that lets you use **NVIDIA NIM** models as the chat model for n8n's AI nodes: **AI Agent**, **Basic LLM Chain**, **Question and Answer Chain**, **Summarization Chain** and the rest.

It works with NVIDIA-hosted models on [build.nvidia.com](https://build.nvidia.com/) and with **self-hosted NIM** containers, because both expose an OpenAI-compatible API.

- Searchable model picker, loaded live from the endpoint's `/models` list (embedding, reranking and safety models are hidden; any model can still be entered by ID)
- Tool calling, so it works as the brain of an **AI Agent** with tools
- Streaming, temperature, top-p, penalties, max tokens, timeout and retries
- A credential test that actually checks your API key
- Built on n8n's official [AI Node SDK](https://www.npmjs.com/package/@n8n/ai-node-sdk): no runtime dependencies, and n8n's own proxy settings, retry handling and LLM logging apply to every call

[Installation](#installation) · [Credentials](#credentials) · [Usage](#usage) · [Compatibility](#compatibility) · [Development](#development) · [Version history](#version-history)

## Installation

In n8n, go to **Settings → Community Nodes → Install**, enter `n8n-nodes-nvidia-nim-chat-model` and confirm. See n8n's [community nodes installation guide](https://docs.n8n.io/integrations/community-nodes/installation/) for details and for queue-mode or Docker setups.

## Credentials

Create an **NVIDIA NIM API** credential:

| Field        | Value                                                                                                                                                                                             |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **API Key**  | An NVIDIA API key (starts with `nvapi-`). Get one from any model page on [build.nvidia.com](https://build.nvidia.com/) → _Get API Key_. Leave empty for a self-hosted NIM without authentication. |
| **Base URL** | `https://integrate.api.nvidia.com/v1` (default) for NVIDIA-hosted models, or your NIM's address, e.g. `http://nim:8000/v1`.                                                                       |

**Test** checks the key. NVIDIA's public `/models` list answers without authentication, so the test calls NVIDIA Cloud Functions instead, which returns 403 for an invalid key. For a self-hosted NIM it checks that `{Base URL}/models` is reachable.

## Usage

1. Add an **AI Agent** (or **Basic LLM Chain**) node.
2. Click the **Chat Model** connector and pick **NVIDIA NIM Chat Model**.
3. Select the credential and a model, e.g. `mistralai/mistral-large-4-1t-a52b` or `nvidia/nemotron-3-ultra-550b-a55b`.

Tips:

- **Model availability varies by account and changes over time.** NVIDIA retires models (for example `meta/llama-3.1-8b-instruct` reached end of life in August 2026). A `404 … not found for account`, `400 … DEGRADED function` or `410 Gone` error means that model is unavailable to your key right now, so pick another.
- **Reasoning models** spend tokens on hidden reasoning before answering. If replies come back empty, raise _Maximum Number of Tokens_.
- **Agents need tool calling.** Pick a model that supports it, such as the Mistral Large or Nemotron Ultra families.

## Compatibility

- Requires an n8n version that supports the AI Node SDK (`aiNodeSdkVersion: 1`).
- Tested with **n8n 2.50.9** (Docker image `docker.n8n.io/n8nio/n8n:2.50.9`) on 2026-12-13.

## Development

```sh
npm install --ignore-scripts   # skips a native n8n dependency that is not needed here
npm run lint                    # n8n's community-node lint rules (strict mode)
npm test                        # unit tests, offline
NVIDIA_API_KEY=nvapi-... npm run test:live   # live API: credential test, model list, chat, tool calling, streaming
NVIDIA_API_KEY=nvapi-... npm run test:e2e    # installs the packed package into n8n in Docker and runs a workflow
npm run dev                     # n8n with this node loaded, for manual testing
```

The end-to-end test (`test/e2e/run.sh`) installs the `npm pack` tarball into a real n8n container the way the Community Nodes installer does. It then runs a workflow where a Basic LLM Chain and an AI Agent (with the Calculator tool) both use this node, and checks the answers and that the agent called the tool. Set `N8N_IMAGE` to test another n8n version and `NVIDIA_TEST_MODEL` to test another model.

Releases are published to npm from GitHub Actions with [npm provenance](https://docs.npmjs.com/generating-provenance-statements), as n8n requires for community nodes: run `npm run release` locally to bump the version, tag and push, and the **Publish** workflow does the rest.

## Resources

- [NVIDIA NIM for LLMs documentation](https://docs.nvidia.com/nim/large-language-models/latest/)
- [NVIDIA API catalog](https://build.nvidia.com/)
- [n8n community nodes documentation](https://docs.n8n.io/integrations/#community-nodes)

## Version history

See [CHANGELOG.md](CHANGELOG.md) and the [GitHub releases](https://github.com/jus-a-dev/n8n-nodes-nvidia-nim/releases).

Each release is also mirrored to GitHub Packages as `@jus-a-dev/n8n-nodes-nvidia-nim-chat-model`, which makes it show in this repository's Packages sidebar. Install from npm (`n8n-nodes-nvidia-nim-chat-model`), not from the mirror.

## License

[MIT](LICENSE). Not affiliated with or endorsed by NVIDIA. NVIDIA and NIM are trademarks of NVIDIA Corporation.
