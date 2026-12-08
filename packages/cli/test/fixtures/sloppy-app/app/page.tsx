"use client"

import { useState } from "react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { PricingCard } from "@/components/pricing-card"

const stats = [
  { label: "Active users", value: "12,400" },
  { label: "Uptime", value: "99.98%" },
  { label: "Countries", value: "38" },
]

export default function Home() {
  const [email, setEmail] = useState("")
  const [open, setOpen] = useState(false)

  return (
    <main className="min-h-screen bg-white text-gray-900">
      <nav className="flex items-center justify-between px-[24px] py-[18px] border-b border-gray-200">
        <Link href="#features" className="text-[15px] font-semibold text-slate-900">
          Acme
        </Link>
        <div className="flex gap-[14px] text-sm text-gray-600">
          <a href="#pricing" className="hover:text-gray-900">Pricing</a>
          <a href="#faq" className="hover:text-gray-900">FAQ</a>
        </div>
        <button className="rounded-[10px] bg-blue-600 px-4 py-2 text-white hover:bg-blue-700" onClick={() => setOpen(true)}>
          Get started
        </button>
      </nav>

      <section className="mx-auto max-w-6xl px-6 py-24 text-center">
        <span className="inline-block rounded-full bg-blue-50 px-3 py-1 text-xs font-medium text-blue-700">
          New: release #2048 is out
        </span>
        <h1 className="mt-6 text-[56px] font-bold leading-tight tracking-tight text-gray-900">
          Ship faster with Acme
        </h1>
        <p className="mx-auto mt-4 max-w-2xl text-lg text-gray-600">
          The all-in-one platform for teams who want to move quickly without breaking things.
        </p>
        <div className="mt-8 flex justify-center gap-3">
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@company.com"
            className="w-72 rounded-lg border border-gray-300 px-4 py-2 focus:ring-2 focus:ring-blue-500"
          />
          <input type="hidden" name="source" value="hero" />
          <Button>Join waitlist</Button>
        </div>
      </section>

      <section id="features" className="bg-gray-50 py-20">
        <div className="mx-auto grid max-w-6xl gap-[30px] px-6 md:grid-cols-3">
          {stats.map((s) => (
            <div key={s.label} className="rounded-xl bg-white p-6 shadow-[0_4px_14px_rgba(0,0,0,0.06)]">
              <div className="text-[32px] font-bold text-indigo-600">{s.value}</div>
              <div className="mt-1 text-sm text-gray-500">{s.label}</div>
            </div>
          ))}
        </div>
      </section>

      <section id="pricing" className="py-20">
        <div className="mx-auto max-w-6xl px-6">
          <h2 className="text-3xl font-bold text-gray-900">Pricing</h2>
          <div className="mt-10 grid gap-6 md:grid-cols-3">
            <PricingCard name="Starter" price="$0" />
            <PricingCard name="Pro" price="$29" highlighted />
            <PricingCard name="Team" price="$99" />
          </div>
        </div>
      </section>

      <section className="py-16" style={{ background: "#f5f3ff", borderTop: "1px solid #e9d5ff" }}>
        <div className="mx-auto max-w-3xl px-6">
          <h3 className="text-[22px] font-semibold text-purple-900">Questions?</h3>
          <textarea className="mt-4 w-full rounded-[8px] border border-purple-200 p-[10px]" rows={4} />
          <select className="mt-3 rounded-md border border-gray-300 px-2 py-1">
            <option>Sales</option>
            <option>Support</option>
          </select>
        </div>
      </section>

      {open && (
        <dialog open className="fixed inset-0 z-[999] bg-black/50">
          <div className="mx-auto mt-40 max-w-md rounded-2xl bg-white p-8">
            <p className="text-gray-700">Thanks for your interest!</p>
            <button className="mt-4 text-sm text-red-600 duration-[350ms]" onClick={() => setOpen(false)}>
              Close
            </button>
          </div>
        </dialog>
      )}

      <footer className="border-t border-gray-200 py-10 text-center text-sm text-gray-500">
        © 2026 Acme, Inc. &#169; All rights reserved.
      </footer>
    </main>
  )
}
