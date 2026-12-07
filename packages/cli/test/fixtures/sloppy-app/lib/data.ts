export type Plan = {
  id: string
  name: string
  monthly: number
  yearly: number
  features: string[]
  highlighted?: boolean
}

export const plans: Plan[] = [
  {
    id: "starter",
    name: "Starter",
    monthly: 0,
    yearly: 0,
    features: ["1 project", "Community support", "Basic analytics"],
  },
  {
    id: "pro",
    name: "Pro",
    monthly: 29,
    yearly: 290,
    features: ["Unlimited projects", "Priority support", "Custom domains", "Advanced analytics"],
    highlighted: true,
  },
  {
    id: "team",
    name: "Team",
    monthly: 99,
    yearly: 990,
    features: ["Everything in Pro", "SSO", "Audit log", "Role-based access"],
  },
]

export const faqs = [
  { q: "Can I cancel anytime?", a: "Yes. Your plan stays active until the end of the billing period." },
  { q: "Do you offer refunds?", a: "We offer a 14-day refund window on all paid plans." },
  { q: "Is there a free trial?", a: "The Starter plan is free forever, no card required." },
  { q: "Can I change plans later?", a: "Upgrade or downgrade at any time from the billing page." },
]

export const testimonials = [
  { name: "Dana K.", role: "CTO, Northwind", quote: "We shipped our new dashboard in a week." },
  { name: "Luis M.", role: "Founder, Brightside", quote: "The fastest setup we have ever had." },
  { name: "Priya S.", role: "Lead engineer, Lumen", quote: "Our team finally agrees on one way to build." },
]

export function priceFor(plan: Plan, period: "monthly" | "yearly") {
  return period === "monthly" ? plan.monthly : plan.yearly
}

export function savings(plan: Plan) {
  if (!plan.monthly) return 0
  return Math.round((1 - plan.yearly / (plan.monthly * 12)) * 100)
}
