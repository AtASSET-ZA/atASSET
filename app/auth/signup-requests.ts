import { useEffect, useState } from 'react';
import type { BillingPlan } from '../../lib/billing-shared';

const AUTH_BASE_PATH = "/api/auth";

export function useSignupPricing() {
  const [terms,setTerms]=useState({trial_days:30,monthly_credits:500,version:0});
  const [billingPlans, setBillingPlans] = useState<BillingPlan[]>([]);
  const [billingHeld,setBillingHeld]=useState(false);
  const [billingPricingError, setBillingPricingError] = useState("");
  useEffect(() => {
    let active=true;
    fetch('/api/billing/plans', {cache:'no-store'}).then(async response => {
      const data = await response.json();
      if (!response.ok || !Array.isArray(data.plans) || !data.terms?.version) throw Error(data.error);
      if (!active) return;
      setBillingHeld(data.billingHeld === true);
      setBillingPlans(data.plans);
      setTerms(data.terms);
    }).catch(() => {
      if (active) setBillingPricingError('Signup pricing could not be loaded. Refresh before creating an account.');
    });
    return()=>{active=false;};
  }, []);

  return { plans: billingPlans, held: billingHeld, pricingError: billingPricingError, terms };
}

export function getNestedRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }

  return value as Record<string, unknown>;
}

async function readResponsePayload(response: Response) {
  const contentType = response.headers.get("content-type") ?? "";

  if (contentType.includes("application/json")) {
    return response.json().catch(() => null);
  }

  const text = await response.text().catch(() => "");
  return text.trim() ? { message: text } : null;
}

function extractErrorMessage(payload: unknown): string | null {
  if (typeof payload === "string" && payload.trim()) {
    return payload;
  }

  const record = getNestedRecord(payload);

  if (!record) {
    return null;
  }

  const errorRecord = getNestedRecord(record.error);
  const dataRecord = getNestedRecord(record.data);

  const candidates = [
    record.message,
    record.error,
    record.reason,
    errorRecord?.message,
    errorRecord?.error,
    dataRecord?.message,
    dataRecord?.error,
  ];

  for (const candidate of candidates) {
    if (typeof candidate === "string" && candidate.trim()) {
      return candidate;
    }
  }

  return null;
}

export async function postAuth(path: string, body: Record<string, unknown>) {
  const response = await fetch(`${AUTH_BASE_PATH}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    credentials: "include",
    body: JSON.stringify(body),
  });

  const payload = await readResponsePayload(response);

  if (response.status === 404) {
    throw new Error(
      "Authentication backend not connected yet. Mount Better Auth at /api/auth and this page is ready.",
    );
  }

  if (!response.ok) {
    throw new Error(
      extractErrorMessage(payload) ??
        "Authentication request failed. Please try again.",
    );
  }

  return payload;
}
