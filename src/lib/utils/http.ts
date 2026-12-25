import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { AppError } from "@/lib/auth/session";

export function jsonOk(data: unknown, status = 200) {
  return NextResponse.json(data, { status });
}

export function handleApiError(err: unknown) {
  if (err instanceof AppError) {
    return NextResponse.json(
      {
        error: err.code,
        message: err.message,
        ...(err.details ? { details: err.details } : {}),
      },
      { status: err.statusCode }
    );
  }

  if (err instanceof ZodError) {
    return NextResponse.json(
      {
        error: "VALIDATION_ERROR",
        message: "Invalid request payload.",
        issues: err.issues.map((i) => ({
          path: i.path.join("."),
          message: i.message,
        })),
      },
      { status: 400 }
    );
  }

  const message =
    err instanceof Error ? err.message : "An unexpected error occurred.";
  return NextResponse.json(
    {
      error: "INTERNAL_ERROR",
      message,
    },
    { status: 500 }
  );
}
