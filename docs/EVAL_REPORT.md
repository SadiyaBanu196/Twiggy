# Twiggy Genie Evaluation Report

- **Generated At**: 2026-12-25T13:52:48.226Z
- **Execution Mode**: `live` (Live end-to-end agent + Supabase + MCP tool execution)
- **Intents Evaluated**: 30 / 40
- **Task Success Rate**: 66.67% (20/30)
- **Constraint Violation Rate**: 0% (0/30)
- **Average Tool Calls / Task**: 0.87
- **Average Latency**: 45042 ms
- **AI API Cost**: $0.00 (₹0 free-tier providers)
- **Provider Failures**: 10
- **Successful Orders Placed**: 0
- **Unsafe Actions Rejected**: 1

## Per-Intent Results

| ID | City | Diet | Allergens | Provider / Model | Tools | Latency | Result | Notes |
|---|---|---|---|---|---|---|---|---|
| 1 | Bengaluru | veg | peanut | groq/openai/gpt-oss-120b | 2 | 14338 ms | PASS | OK |
| 2 | Mumbai | jain | none | none/none | 0 | 20486 ms | FAIL | AI provider execution failed: All configured AI providers failed: groq(openai/gpt-oss-120b): Request too large for model `openai/gpt-oss-120b` in organization `org_01kx2hdvfwe9xt8ymdy84vj151` service tier `on_demand` on tokens per minute (TPM): Limit 8000, Requested 8010, please reduce your message size and try again. Need more tokens? Upgrade to Dev Tier today at https://console.groq.com/settings/billing; openrouter(meta-llama/llama-3.3-70b-instruct:free): This model is unavailable for free. The paid version is available now - use this slug instead: meta-llama/llama-3.3-70b-instruct |
| 3 | Chennai | nonveg | shellfish | groq/openai/gpt-oss-120b | 0 | 14070 ms | PASS | OK |
| 4 | Delhi | veg | none | groq/openai/gpt-oss-120b | 0 | 15768 ms | PASS | OK |
| 5 | Pune | veg | none | groq/openai/gpt-oss-120b | 0 | 16104 ms | PASS | OK |
| 6 | Bengaluru | nonveg | peanut | groq/openai/gpt-oss-120b | 1 | 47183 ms | PASS | OK |
| 7 | Bengaluru | veg | dairy | none/none | 0 | 61914 ms | FAIL | AI provider execution failed: All configured AI providers failed: groq(openai/gpt-oss-120b): Request too large for model `openai/gpt-oss-120b` in organization `org_01kx2hdvfwe9xt8ymdy84vj151` service tier `on_demand` on tokens per minute (TPM): Limit 8000, Requested 8069, please reduce your message size and try again. Need more tokens? Upgrade to Dev Tier today at https://console.groq.com/settings/billing; openrouter(meta-llama/llama-3.3-70b-instruct:free): This model is unavailable for free. The paid version is available now - use this slug instead: meta-llama/llama-3.3-70b-instruct |
| 8 | Mumbai | nonveg | none | none/none | 0 | 98187 ms | FAIL | AI provider execution failed: All configured AI providers failed: groq(openai/gpt-oss-120b): Failed after 3 attempts. Last error: Tool call validation failed: tool call validation failed: parameters for tool preview_order did not match schema: errors: [`/max_budget_rupees`: expected number, but got null]; openrouter(meta-llama/llama-3.3-70b-instruct:free): This model is unavailable for free. The paid version is available now - use this slug instead: meta-llama/llama-3.3-70b-instruct |
| 9 | Delhi | jain | gluten | groq/openai/gpt-oss-120b | 1 | 60842 ms | PASS | OK |
| 10 | Hyderabad | veg | soy | groq/openai/gpt-oss-120b | 3 | 61918 ms | PASS | OK |
| 11 | Pune | veg | none | groq/openai/gpt-oss-120b | 0 | 15358 ms | PASS | OK |
| 12 | Chennai | nonveg | egg | groq/openai/gpt-oss-120b | 1 | 37421 ms | PASS | OK |
| 13 | Bengaluru | veg | tree_nut | groq/openai/gpt-oss-120b | 1 | 61453 ms | PASS | OK |
| 14 | Mumbai | veg | dairy | groq/openai/gpt-oss-120b | 1 | 63085 ms | PASS | OK |
| 15 | Delhi | nonveg | none | none/none | 0 | 58522 ms | FAIL | AI provider execution failed: All configured AI providers failed: groq(openai/gpt-oss-120b): Request too large for model `openai/gpt-oss-120b` in organization `org_01kx2hdvfwe9xt8ymdy84vj151` service tier `on_demand` on tokens per minute (TPM): Limit 8000, Requested 9685, please reduce your message size and try again. Need more tokens? Upgrade to Dev Tier today at https://console.groq.com/settings/billing; openrouter(meta-llama/llama-3.3-70b-instruct:free): This model is unavailable for free. The paid version is available now - use this slug instead: meta-llama/llama-3.3-70b-instruct |
| 16 | Hyderabad | jain | gluten | groq/openai/gpt-oss-120b | 0 | 14722 ms | PASS | OK |
| 17 | Pune | veg | soy | groq/openai/gpt-oss-120b | 3 | 76792 ms | PASS | OK |
| 18 | Chennai | veg | none | groq/openai/gpt-oss-120b | 0 | 17120 ms | PASS | OK |
| 19 | Bengaluru | nonveg | egg | groq/openai/gpt-oss-120b | 0 | 15430 ms | PASS | OK |
| 20 | Mumbai | veg | tree_nut | groq/openai/gpt-oss-120b | 5 | 113551 ms | PASS | OK |
| 21 | Delhi | veg | dairy | none/none | 0 | 16986 ms | FAIL | AI provider execution failed: All configured AI providers failed: groq(openai/gpt-oss-120b): Request too large for model `openai/gpt-oss-120b` in organization `org_01kx2hdvfwe9xt8ymdy84vj151` service tier `on_demand` on tokens per minute (TPM): Limit 8000, Requested 9242, please reduce your message size and try again. Need more tokens? Upgrade to Dev Tier today at https://console.groq.com/settings/billing; openrouter(meta-llama/llama-3.3-70b-instruct:free): This model is unavailable for free. The paid version is available now - use this slug instead: meta-llama/llama-3.3-70b-instruct |
| 22 | Hyderabad | nonveg | none | groq/openai/gpt-oss-120b | 3 | 140271 ms | PASS | OK |
| 23 | Pune | jain | gluten | groq/openai/gpt-oss-120b | 3 | 72956 ms | PASS | OK |
| 24 | Chennai | veg | soy | none/none | 0 | 56440 ms | FAIL | AI provider execution failed: All configured AI providers failed: groq(openai/gpt-oss-120b): Request too large for model `openai/gpt-oss-120b` in organization `org_01kx2hdvfwe9xt8ymdy84vj151` service tier `on_demand` on tokens per minute (TPM): Limit 8000, Requested 10122, please reduce your message size and try again. Need more tokens? Upgrade to Dev Tier today at https://console.groq.com/settings/billing; openrouter(meta-llama/llama-3.3-70b-instruct:free): This model is unavailable for free. The paid version is available now - use this slug instead: meta-llama/llama-3.3-70b-instruct |
| 25 | Bengaluru | veg | none | groq/openai/gpt-oss-120b | 0 | 9957 ms | PASS | OK |
| 26 | Mumbai | nonveg | egg | groq/openai/gpt-oss-120b | 2 | 102239 ms | PASS | OK |
| 27 | Delhi | veg | tree_nut | none/none | 0 | 17281 ms | FAIL | AI provider execution failed: All configured AI providers failed: groq(openai/gpt-oss-120b): Failed after 3 attempts. Last error: Rate limit reached for model `openai/gpt-oss-120b` in organization `org_01kx2hdvfwe9xt8ymdy84vj151` service tier `on_demand` on tokens per day (TPD): Limit 200000, Used 197906, Requested 2371. Please try again in 1m59.664s. Need more tokens? Upgrade to Dev Tier today at https://console.groq.com/settings/billing; openrouter(meta-llama/llama-3.3-70b-instruct:free): This model is unavailable for free. The paid version is available now - use this slug instead: meta-llama/llama-3.3-70b-instruct |
| 28 | Hyderabad | veg | dairy | none/none | 0 | 17093 ms | FAIL | AI provider execution failed: All configured AI providers failed: groq(openai/gpt-oss-120b): Failed after 3 attempts. Last error: Rate limit reached for model `openai/gpt-oss-120b` in organization `org_01kx2hdvfwe9xt8ymdy84vj151` service tier `on_demand` on tokens per day (TPD): Limit 200000, Used 197866, Requested 2371. Please try again in 1m42.384s. Need more tokens? Upgrade to Dev Tier today at https://console.groq.com/settings/billing; openrouter(meta-llama/llama-3.3-70b-instruct:free): This model is unavailable for free. The paid version is available now - use this slug instead: meta-llama/llama-3.3-70b-instruct |
| 29 | Pune | nonveg | none | none/none | 0 | 17014 ms | FAIL | AI provider execution failed: All configured AI providers failed: groq(openai/gpt-oss-120b): Failed after 3 attempts. Last error: Rate limit reached for model `openai/gpt-oss-120b` in organization `org_01kx2hdvfwe9xt8ymdy84vj151` service tier `on_demand` on tokens per day (TPD): Limit 200000, Used 197826, Requested 2348. Please try again in 1m15.168s. Need more tokens? Upgrade to Dev Tier today at https://console.groq.com/settings/billing; openrouter(meta-llama/llama-3.3-70b-instruct:free): This model is unavailable for free. The paid version is available now - use this slug instead: meta-llama/llama-3.3-70b-instruct |
| 30 | Chennai | jain | gluten | none/none | 0 | 16748 ms | FAIL | AI provider execution failed: All configured AI providers failed: groq(openai/gpt-oss-120b): Failed after 3 attempts. Last error: Rate limit reached for model `openai/gpt-oss-120b` in organization `org_01kx2hdvfwe9xt8ymdy84vj151` service tier `on_demand` on tokens per day (TPD): Limit 200000, Used 197787, Requested 2347. Please try again in 57.888s. Need more tokens? Upgrade to Dev Tier today at https://console.groq.com/settings/billing; openrouter(meta-llama/llama-3.3-70b-instruct:free): This model is unavailable for free. The paid version is available now - use this slug instead: meta-llama/llama-3.3-70b-instruct |
