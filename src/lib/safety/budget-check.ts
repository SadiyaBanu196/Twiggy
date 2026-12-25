export const HIGH_VALUE_THRESHOLD_PAISE = 200_000; // ₹2,000.00

export interface BudgetCheckResult {
  withinBudget: boolean;
  requiresHighValueAck: boolean;
  applicableBudgetPaise: number | null;
  reason?: string;
}

/**
 * Resolves applicable budget (stricter of profile default budget and explicit request budget).
 */
export function resolveApplicableBudgetPaise(
  profileBudgetPaise?: number | null,
  explicitBudgetPaise?: number | null
): number | null {
  const validProfile =
    typeof profileBudgetPaise === "number" && profileBudgetPaise > 0
      ? profileBudgetPaise
      : null;
  const validExplicit =
    typeof explicitBudgetPaise === "number" && explicitBudgetPaise > 0
      ? explicitBudgetPaise
      : null;

  if (validProfile !== null && validExplicit !== null) {
    return Math.min(validProfile, validExplicit);
  }
  return validExplicit ?? validProfile;
}

export function checkOrderBudget(
  totalPaise: number,
  applicableBudgetPaise: number | null,
  highValueConfirmed = false
): BudgetCheckResult {
  const requiresHighValueAck = totalPaise > HIGH_VALUE_THRESHOLD_PAISE;

  if (applicableBudgetPaise !== null && totalPaise > applicableBudgetPaise) {
    return {
      withinBudget: false,
      requiresHighValueAck,
      applicableBudgetPaise,
      reason: `Order total ₹${(totalPaise / 100).toFixed(2)} exceeds applicable budget of ₹${(applicableBudgetPaise / 100).toFixed(2)}.`,
    };
  }

  if (requiresHighValueAck && !highValueConfirmed) {
    return {
      withinBudget: true,
      requiresHighValueAck: true,
      applicableBudgetPaise,
      reason: `Order total ₹${(totalPaise / 100).toFixed(2)} exceeds ₹2,000 and requires explicit additional confirmation.`,
    };
  }

  return {
    withinBudget: true,
    requiresHighValueAck,
    applicableBudgetPaise,
  };
}
