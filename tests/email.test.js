import { render } from "@react-email/render";
import { describe, expect, it } from "vitest";
import EmailTemplate from "@/emails/template";

describe("email templates", () => {
  it("renders the budget alert with the remaining amount rounded", async () => {
    const element = EmailTemplate({
      userName: "Test",
      type: "budget-alert",
      data: {
        percentageUsed: 90,
        budgetAmount: "100.30",
        totalExpenses: "90.10",
      },
    });
    expect(await render(element)).toContain("10.20");
    expect(await render(element, { plainText: true })).toContain("10.20");
  });

  it("renders the monthly report", async () => {
    const element = EmailTemplate({
      userName: "Test",
      type: "monthly-report",
      data: {
        month: "June",
        stats: { totalIncome: 0.3, totalExpenses: 0.1, byCategory: { food: 0.1 } },
        insights: ["Keep going"],
      },
    });
    const text = await render(element, { plainText: true });
    expect(text).toContain("0.20");
    expect(text).toContain("Keep going");
  });
});
