"use client";

import { LedgerAmount } from "@/components/features/budget/LedgerAmount";

import { useState } from "react";
import { splitExpenseEqually } from "@/lib/expense-split";

export function ExpenseSplitPreview({ title, amountMinor, currency }: {
  title: string; amountMinor: string; currency: string;
}) {
  const [people, setPeople] = useState("2");
  const split = /^\d{1,3}$/.test(people) ? splitExpenseEqually(amountMinor, Number(people)) : null;
  return <details className="w-full">
    <summary className="cursor-pointer">Preview equal split<span className="sr-only"> for {title}</span></summary>
    <label className="mt-2 block">Number of people (2–100)
      <input type="number" min={2} max={100} step={1} value={people} onChange={event => setPeople(event.target.value)}
        className="ml-2 w-20 rounded border px-2 py-1" />
    </label>
    {split ? <div role="status" className="my-2">
      {split.extraCount > 0 && <p>{split.extraCount} {split.extraCount === 1 ? "person pays" : "people pay"} <LedgerAmount amountMinor={split.extraMinor} currency={currency} /> each.</p>}
      <p>{split.baseCount} {split.baseCount === 1 ? "person pays" : "people pay"} <LedgerAmount amountMinor={split.baseMinor} currency={currency} /> each.</p>
    </div> : <p role="status">Enter a whole number from 2 through 100.</p>}
    <p className="text-xs text-[var(--color-text-secondary)]">Private estimate for this expense.</p>
  </details>;
}
