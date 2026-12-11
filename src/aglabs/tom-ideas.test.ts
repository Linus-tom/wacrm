import { describe, expect, it } from "vitest";
import { parseAgendaQuestion } from "@/aglabs/agenda/tom";
import { parseOrderQuestion } from "@/aglabs/orders/tom";
import { TOM_IDEAS, tomIdeasFor } from "./tom-ideas";

const titles = (ideas: { title: string }[]) => ideas.map((i) => i.title);

describe("tomIdeasFor", () => {
  it("keeps every idea for a company without a managed agent or modules", () => {
    expect(titles(tomIdeasFor({ managedAgent: false, modules: [] }))).toEqual(titles(TOM_IDEAS));
  });

  it("leaves the welcome menu out when a managed agent answers", () => {
    const ideas = titles(tomIdeasFor({ managedAgent: true, modules: [] }));
    expect(ideas).not.toContain("Montar um menu de boas-vindas");
    expect(ideas[0]).toBe("Quem retomar hoje");
  });

  it("puts the day's Agenda first for a company with the Agenda", () => {
    const ideas = tomIdeasFor({ managedAgent: true, modules: ["agenda"] });
    expect(ideas[0].title).toBe("Agenda de hoje");
  });

  it("asks the Agenda in words the CRM answers by itself", () => {
    const agenda = tomIdeasFor({ managedAgent: false, modules: ["agenda"] })[0];
    expect(parseAgendaQuestion(agenda.prompt, "2026-12-11")).not.toBeNull();
  });

  it("asks about orders in words the CRM answers by itself", () => {
    const ideas = tomIdeasFor({ managedAgent: true, modules: ["orders"] });
    expect(ideas[0].title).toBe("Pedidos de hoje");
    expect(parseOrderQuestion(ideas[0].prompt)).not.toBeNull();
  });
});
