# AI & Starter Disclosure

Bootstrapped from the author's personal pre-event starter (CI, LLM routing, security middleware, test scaffolding). All product features were built during the event.

## Runtime AI Models
- Primary extraction & question prioritization: Groq (`openai/gpt-oss-120b`)
- Automatic fallback: Google Gemini (`gemini-3.5-flash-lite`, optional `gemini-3.8-flash`)
- Local development fallback: vLLM (`nvidia/Qwen3-14B-NVFP4`)

## Development Assistance
- Architecture planning and code generation assisted by local opencode (`nvidia/Qwen3-14B-NVFP4`) and AI assistants; all code, tests, schemas, and verification logic were reviewed, tested, and integrated by Suyash Satish Kerkar during the official build window.
