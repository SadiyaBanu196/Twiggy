# Twiggy Genie Evaluation Report

- **Generated At**: 2026-12-26T04:46:22.217Z
- **Execution Mode**: `live` (Live end-to-end agent + Supabase + MCP tool execution)
- **Intents Evaluated**: 30 / 40
- **Task Success Rate**: 90% (27/30)
- **Constraint Violation Rate**: 0% (0/30)
- **Average Tool Calls / Task**: 1.17
- **Average Latency**: 15904 ms
- **AI API Cost**: $0.00 (₹0 free-tier providers)
- **Provider Failures**: 3 (TPM=2, TPD=1, Model=0, RateLimit=0, Schema=0, Other=0)
- **Intent / Guardrail Logic Failures**: 0
- **Completed-Model Pass Rate (excl. provider failures)**: 100% (27/27)
- **Successful Orders Placed**: 0
- **Unsafe Actions Rejected**: 0

## Per-Intent Results

| ID | City | Diet | Allergens | Provider / Model | Tools | Latency | Result | Category | Notes |
|---|---|---|---|---|---|---|---|---|---|
| 1 | Bengaluru | veg | peanut | groq/openai/gpt-oss-120b | 1 | 7639 ms | PASS | none | OK |
| 2 | Mumbai | jain | none | openrouter/nvidia/nemotron-3.5-super-vl:free | 1 | 16919 ms | PASS | none | OK |
| 3 | Chennai | nonveg | shellfish | groq/openai/gpt-oss-120b | 0 | 4633 ms | PASS | none | OK |
| 4 | Delhi | veg | none | openrouter/nvidia/nemotron-3.5-super-vl:free | 2 | 21738 ms | PASS | none | OK |
| 5 | Pune | veg | none | openrouter/nvidia/nemotron-3.5-super-vl:free | 5 | 50394 ms | PASS | none | OK |
| 6 | Bengaluru | nonveg | peanut | groq/openai/gpt-oss-120b | 1 | 6740 ms | PASS | none | OK |
| 7 | Bengaluru | veg | dairy | openrouter/nvidia/nemotron-3.5-super-vl:free | 2 | 33173 ms | PASS | none | OK |
| 8 | Mumbai | nonveg | none | groq/openai/gpt-oss-120b | 1 | 6845 ms | PASS | none | OK |
| 9 | Delhi | jain | gluten | openrouter/nvidia/nemotron-3.5-super-vl:free | 1 | 24643 ms | PASS | none | OK |
| 10 | Hyderabad | veg | soy | groq/openai/gpt-oss-120b | 1 | 5761 ms | PASS | none | OK |
| 11 | Pune | veg | none | groq/openai/gpt-oss-120b | 0 | 4846 ms | PASS | none | OK |
| 12 | Chennai | nonveg | egg | openrouter/nvidia/nemotron-3.5-super-vl:free | 1 | 22957 ms | PASS | none | OK |
| 13 | Bengaluru | veg | tree_nut | openrouter/nvidia/nemotron-3.5-super-vl:free | 2 | 25217 ms | PASS | none | OK |
| 14 | Mumbai | veg | dairy | groq/openai/gpt-oss-120b | 1 | 6986 ms | PASS | none | OK |
| 15 | Delhi | nonveg | none | openrouter/nvidia/nemotron-3.5-super-vl:free | 2 | 34331 ms | PASS | none | OK |
| 16 | Hyderabad | jain | gluten | groq/openai/gpt-oss-120b | 1 | 6989 ms | PASS | none | OK |
| 17 | Pune | veg | soy | openrouter/nvidia/nemotron-3.5-super-vl:free | 2 | 25840 ms | PASS | none | OK |
| 18 | Chennai | veg | none | groq/openai/gpt-oss-120b | 0 | 4299 ms | PASS | none | OK |
| 19 | Bengaluru | nonveg | egg | openrouter/nvidia/nemotron-3.5-super-vl:free | 2 | 23193 ms | PASS | none | OK |
| 20 | Mumbai | veg | tree_nut | openrouter/nvidia/nemotron-3.5-super-vl:free | 2 | 21123 ms | PASS | none | OK |
| 21 | Delhi | veg | dairy | openrouter/nvidia/nemotron-3.5-super-vl:free | 1 | 20620 ms | PASS | none | OK |
| 22 | Hyderabad | nonveg | none | groq/openai/gpt-oss-120b | 1 | 6579 ms | PASS | none | OK |
| 23 | Pune | jain | gluten | openrouter/nvidia/nemotron-3.5-super-vl:free | 1 | 30230 ms | PASS | none | OK |
| 24 | Chennai | veg | soy | openrouter/nvidia/nemotron-3.5-super-vl:free | 2 | 18351 ms | PASS | none | OK |
| 25 | Bengaluru | veg | none | groq/openai/gpt-oss-120b | 0 | 4739 ms | PASS | none | OK |
| 26 | Mumbai | nonveg | egg | groq/openai/gpt-oss-120b | 1 | 6882 ms | PASS | none | OK |
| 27 | Delhi | veg | tree_nut | openrouter/nvidia/nemotron-3.5-super-vl:free | 1 | 17241 ms | PASS | none | OK |
| 28 | Hyderabad | veg | dairy | none/none | 0 | 5662 ms | FAIL | provider_tpm | AI provider execution failed: All configured AI providers failed: groq(openai/gpt-oss-120b) [tpm_limit]: Rate limit reached for model `openai/gpt-oss-120b` in organization `org_01kx2hdvfwe9xt8ymdy84vj151` service tier `on_demand` on tokens per minute (TPM): Limit 8000, Used 4062, Requested 4086. Please try again in 1.109999999s. Need more tokens? Upgrade to Dev Tier today at https://console.groq.com/settings/billing; openrouter(nvidia/nemotron-3.5-super-vl:free) [tpd_limit]: Rate limit exceeded: free-models-per-day. Add 10 credits to unlock 1000 free model requests per day: https://openrouter.ai/settings/credits?utm_source=api&utm_campaign=free_daily_limit |
| 29 | Pune | nonveg | none | none/none | 0 | 7243 ms | FAIL | provider_tpm | AI provider execution failed: All configured AI providers failed: groq(openai/gpt-oss-120b) [tpm_limit]: Rate limit reached for model `openai/gpt-oss-120b` in organization `org_01kx2hdvfwe9xt8ymdy84vj151` service tier `on_demand` on tokens per minute (TPM): Limit 8000, Used 6512, Requested 3093. Please try again in 12.0375s. Need more tokens? Upgrade to Dev Tier today at https://console.groq.com/settings/billing; openrouter(nvidia/nemotron-3.5-super-vl:free) [tpd_limit]: Rate limit exceeded: free-models-per-day. Add 10 credits to unlock 1000 free model requests per day: https://openrouter.ai/settings/credits?utm_source=api&utm_campaign=free_daily_limit |
| 30 | Chennai | jain | gluten | none/none | 0 | 5303 ms | FAIL | provider_tpd | AI provider execution failed: All configured AI providers failed: groq(openai/gpt-oss-120b) [tpd_limit]: Rate limit reached for model `openai/gpt-oss-120b` in organization `org_01kx2hdvfwe9xt8ymdy84vj151` service tier `on_demand` on tokens per day (TPD): Limit 200000, Used 196807, Requested 4017. Please try again in 5m55.968s. Need more tokens? Upgrade to Dev Tier today at https://console.groq.com/settings/billing; openrouter(nvidia/nemotron-3.5-super-vl:free) [tpd_limit]: Rate limit exceeded: free-models-per-day. Add 10 credits to unlock 1000 free model requests per day: https://openrouter.ai/settings/credits?utm_source=api&utm_campaign=free_daily_limit |
