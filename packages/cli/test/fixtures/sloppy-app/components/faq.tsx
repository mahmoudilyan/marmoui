"use client"

import { useState } from "react"
import { faqs } from "@/lib/data"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"

export function Faq() {
  const [openIndex, setOpenIndex] = useState<number | null>(0)

  const toggle = (index: number) => {
    setOpenIndex((current) => (current === index ? null : index))
  }

  return (
    <section id="faq" className="mx-auto max-w-3xl px-6 py-20">
      <h2 className="text-3xl font-bold">Frequently asked questions</h2>
      <div className="mt-8 space-y-4">
        {faqs.map((item, index) => {
          const isOpen = openIndex === index
          return (
            <Card key={item.q}>
              <CardHeader>
                <CardTitle className="text-lg">
                  <span role="button" tabIndex={0} onClick={() => toggle(index)}>
                    {item.q}
                  </span>
                </CardTitle>
              </CardHeader>
              {isOpen && (
                <CardContent>
                  <p className="text-muted-foreground">{item.a}</p>
                </CardContent>
              )}
            </Card>
          )
        })}
      </div>
    </section>
  )
}
