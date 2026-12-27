import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  listUserOrders: vi.fn(async (userId: string) => [
    { id: "o1", user_id: userId, status: "PLACED" },
  ]),
  requireAuthUserId: vi.fn(async () => ({
    userId: "user-1",
    authMethod: "session_cookie" as const,
  })),
  requireAuth: vi.fn(async () => {
    throw new Error("requireAuth should not be called");
  }),
}));

vi.mock("@/lib/auth/session", () => ({
  AppError: class AppError extends Error {},
  requireAuthUserId: mocks.requireAuthUserId,
  requireAuth: mocks.requireAuth,
}));

vi.mock("@/lib/commerce/order-service", () => ({
  listUserOrders: mocks.listUserOrders,
}));

import { GET } from "@/app/api/orders/route";

describe("GET /api/orders", () => {
  it("uses the userId-only auth helper and returns the existing response shape", async () => {
    const response = await GET(new Request("http://localhost/api/orders"));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      orders: [{ id: "o1", user_id: "user-1", status: "PLACED" }],
    });
    expect(mocks.requireAuthUserId).toHaveBeenCalledTimes(1);
    expect(mocks.requireAuth).not.toHaveBeenCalled();
    expect(mocks.listUserOrders).toHaveBeenCalledWith("user-1");
  });
});
