import { describe, expect, it } from "vitest"
import { render, screen } from "@testing-library/react"
import { CardHeader } from "@/components/ui/card"

describe("CardHeader", () => {
  it("com flex-row vira flex, em vez de manter o grid padrão", () => {
    render(<CardHeader className="flex-row items-center">x</CardHeader>)
    const header = screen.getByText("x")
    expect(header).toHaveClass("flex", "flex-row", "items-center")
    expect(header).not.toHaveClass("grid")
  })

  it("sem flex-row continua grid", () => {
    render(<CardHeader className="pb-3">y</CardHeader>)
    expect(screen.getByText("y")).toHaveClass("grid", "pb-3")
  })
})
