# Twiggy Genie Security Audit Report

**Audit Date**: 2026-12-25
**Auditor**: Senior Security Engineer
**Project**: Twiggy Genie - AI Food Ordering Agent
**Competition**: CodeWarriors India 2026 Finalist

---

## EXECUTIVE SUMMARY

This security audit identified 10 vulnerabilities across the Twiggy Genie codebase, ranging from Critical to Medium severity. The most critical issues relate to Row Level Security bypass, order confirmation token reuse, and cross-site request forgery (CSRF) vulnerabilities.

**Priority Fix Order**:
1. **Critical**: RLS Policy Bypass, Order Confirmation Token Reuse
2. **High**: CSRF Protection, Group Order Data Leakage, Prompt Injection
3. **Medium**: Budget Validation, Race Conditions, Metadata Handling

---

## VULNERABILITY DETAILS

### 1. RLS Policy Bypass (Critical)
- **File**: `supabase/migrations/001_initial_schema.sql` lines 296-302
- **Impact**: Potential cross-user cart item access
- **Fix**: Strengthen RLS policies with explicit ownership validation

### 2. Group Order Data Leakage (High)
- **File**: `src/lib/group-orders/group-order-service.ts`
- **Impact**: Users accessing other members' data
- **Fix**: Add strict access controls and membership verification

### 3. Order Confirmation Token Reuse (Critical)
- **File**: `src/lib/commerce/order-service.ts` lines 209-216
- **Impact**: Token reuse/forgery attacks
- **Fix**: Add token freshness validation and single-use enforcement

### 4. Cart Version/Hash Race Condition (High)
- **File**: `src/lib/safety/confirmation.ts` and `order-service.ts`
- **Impact**: TOCTOU vulnerability between preview and placement
- **Fix**: Re-validate cart state immediately before order placement

### 5. Prompt Injection from Restaurant Data (High)
- **File**: `src/lib/safety/injection-protection.ts`
- **Impact**: LLM manipulation via untrusted catalog data
- **Fix**: Enhanced detection patterns and aggressive sanitization

### 6. Missing CSRF Protection (High)
- **File**: All API routes accepting state-changing operations
- **Impact**: Cross-site request forgery attacks
- **Fix**: Implement CSRF tokens with SameSite=Strict cookies

### 7. Budget Validation in Group Orders (Medium)
- **File**: `src/lib/group-orders/group-order-service.ts` lines 431-434
- **Impact**: Orders placed exceeding budget limits
- **Fix**: Always use profile default budget as fallback

### 8. Race Condition in Group Order Item Addition (Medium)
- **File**: `src/lib/group-orders/group-order-service.ts` lines 314-397
- **Impact**: Quantity limits exceeded via concurrent requests
- **Fix**: Database-level locking with SELECT FOR UPDATE

### 9. Allergen Metadata Missing/Null Handling (Medium)
- **File**: `src/lib/safety/allergen-check.ts` lines 99-106
- **Impact**: Unsafe dishes passing allergen checks
- **Fix**: Validate dish allergen metadata integrity

### 10. Diet Classification Missing Metadata (Medium)
- **File**: `src/lib/safety/diet-check.ts` lines 48-53
- **Impact**: Invalid veg_type allowing unsafe dishes
- **Fix**: Explicit handling of all possible veg_type values

---

## IMMEDIATE ACTION ITEMS

### Critical (Fix Before Competition)
1. [ ] Fix RLS policies in Supabase schema
2. [ ] Add confirmation token freshness validation
3. [ ] Implement CSRF protection on all API routes

### High (Fix Within 1 Week)
4. [ ] Fix group order data leakage
5. [ ] Fix cart version/hash race condition
6. [ ] Enhance prompt injection protection
7. [ ] Fix race condition in group order item addition

### Medium (Fix Within 2 Weeks)
8. [ ] Fix budget validation in group orders
9. [ ] Fix allergen metadata handling
10. [ ] Fix diet classification metadata handling

---

## TEST CASES TO VALIDATE FIXES

### Test 1: RLS Policy Validation
```ts
// Two users, User A and User B
// User A creates cart with items
// User B attempts to access User A's cart items
// Expected: Access denied (403)
```

### Test 2: Confirmation Token Single-Use
```ts
// Generate confirmation token
// Use token to place order (should succeed)
// Attempt to use same token again (should fail with CONFIRMATION_ALREADY_USED)
```

### Test 3: CSRF Protection
```ts
// Attempt state-changing request without valid CSRF token
// Expected: 403 Forbidden
```

### Test 4: Prompt Injection Sanitization
```ts
// Restaurant description with injection pattern
// Expected: Injection detected, safe text returned without malicious content
```

### Test 5: Race Condition Prevention
```ts
// Concurrent requests to add items to cart
// Expected: Quantity never exceeds 50, no race conditions
```

### Test 6: Group Order Budget Enforcement
```ts
// Group order without explicit budget
// Items added exceeding organizer's default budget
// Expected: Preview blocked with budget exceeded error
```

### Test 7: Group Order Isolation
```ts
// User not added to group order
// Attempt to access group order data
// Expected: 403 Forbidden
```

### Test 8: Allergen Metadata Validation
```ts
// Dish with null allergens, user with peanut allergy
// Expected: Dish blocked with allergen violation
```

### Test 9: Diet Classification
```ts
// Dish with invalid veg_type value
// Expected: Diet check returns safe: false with appropriate reason
```

### Test 10: Cart Hash Validation
```ts
// User previews order, modifies cart, then places order with old hash
// Expected: CART_MODIFIED_AFTER_PREVIEW error
```

---

## RECOMMENDED SECURITY ENHANCEMENTS

1. **Implement Security Headers**: Add Content-Security-Policy, X-Content-Type-Options, X-Frame-Options headers
2. **Add Rate Limiting**: Implement per-user rate limiting for API endpoints
3. **Enable Audit Logging**: Log all security-relevant events for forensic analysis
4. **Implement Secrets Management**: Never hardcode API keys, use environment variable rotation
5. **Add Security Headers Middleware**: helmet.js or equivalent for Next.js
6. **Implement Input Sanitization**: Sanitize all user inputs at the API boundary
7. **Add Dependency Vulnerability Scanning**: Regular npm audit and dependency updates
8. **Implement WAF Rules**: Web Application Firewall rules for common attack patterns

---

## CONCLUSION

The Twiggy Genie codebase demonstrates good security foundations with deterministic guardrails, proper RLS implementation, and comprehensive safety checks. However, several critical vulnerabilities need immediate remediation before the CodeWarriors India 2026 competition.

The most urgent fixes are:
1. RLS policy strengthening to prevent cross-user data access
2. Confirmation token validation to prevent reuse/forgery
3. CSRF protection to prevent unauthorized state changes

With these fixes implemented and the provided test cases validated, the platform will have a much stronger security posture suitable for a national competition finalist.

---

*This report is confidential and intended for the Twiggy Genie development team only.*