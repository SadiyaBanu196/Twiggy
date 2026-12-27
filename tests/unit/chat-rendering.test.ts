import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  isSafeMarkdownUrl,
  splitTableRow,
  stripUntrustedCatalogTags,
  unescapeMarkdownEscapes,
} from "@/lib/chat/markdown";
import { MarkdownMessage } from "@/components/chat/MarkdownMessage";
import { ToolResultView } from "@/components/chat/ToolResultView";

describe("chat markdown helpers", () => {
  it("normalizes escaped markdown markers", () => {
    expect(unescapeMarkdownEscapes("\\*\\*Paneer\\*\\* and \\_mild\\_")).toBe(
      "**Paneer** and _mild_"
    );
    expect(unescapeMarkdownEscapes("\\| pipe \\| text")).toBe("| pipe | text");
  });

  it("keeps escaped pipes inside table cells", () => {
    expect(splitTableRow("| Paneer \\| Tikka | ₹250 |")).toEqual([
      "Paneer \\| Tikka",
      "₹250",
    ]);
  });

  it("strips only untrusted catalog delimiters for display", () => {
    expect(
      stripUntrustedCatalogTags(
        '<untrusted_catalog_data field="dish_name">Paneer</untrusted_catalog_data>'
      )
    ).toBe("Paneer");
  });

  it("only allows safe markdown link protocols", () => {
    expect(isSafeMarkdownUrl("https://example.com")).toBe(true);
    expect(isSafeMarkdownUrl("/orders")).toBe(true);
    expect(isSafeMarkdownUrl("javascript:alert(1)")).toBe(false);
    expect(isSafeMarkdownUrl("data:text/html,<script>")).toBe(false);
  });
});

describe("MarkdownMessage", () => {
  it("renders headings, bold, inline code, and lists", () => {
    const html = renderToStaticMarkup(
      React.createElement(MarkdownMessage, {
        text: "# Picks\n\n**Paneer Tikka** with `jeera rice`\n\n- Mild\n- Jain",
      })
    );

    expect(html).toContain("<h1");
    expect(html).toContain("<strong");
    expect(html).toContain("Paneer Tikka</strong>");
    expect(html).toContain("<code");
    expect(html).toContain("jeera rice</code>");
    expect(html).toContain("<ul");
    expect(html).toContain("<li");
  });

  it("renders model-escaped markdown instead of literal backslashes", () => {
    const html = renderToStaticMarkup(
      React.createElement(MarkdownMessage, {
        text: "\\*\\*Safe dish\\*\\* and \\_mild\\_",
      })
    );

    expect(html).toContain("Safe dish</strong>");
    expect(html).not.toContain("\\*");
    expect(html).not.toContain("\\_");
  });

  it("renders GFM tables with a responsive horizontal-scroll wrapper and escaped pipes", () => {
    const html = renderToStaticMarkup(
      React.createElement(MarkdownMessage, {
        text: "| Dish | Price |\n| --- | ---: |\n| Paneer \\| Tikka | ₹250 |",
      })
    );

    expect(html).toContain("overflow-x-auto");
    expect(html).toContain("<table");
    expect(html).toContain("Paneer | Tikka");
    expect(html).toContain("₹250");
    expect(html).toContain("text-align:right");
  });

  it("escapes raw HTML and rejects unsafe links", () => {
    const html = renderToStaticMarkup(
      React.createElement(MarkdownMessage, {
        text: '<script>alert("x")</script> <img src=x onerror=alert(1)> [bad](javascript:alert(1))',
      })
    );

    expect(html).not.toContain("<script");
    expect(html).not.toContain("<img");
    expect(html).not.toContain("javascript:");
    expect(html).toContain("&lt;script&gt;");
  });
});

describe("ToolResultView", () => {
  it("renders search_restaurants output as safe readable result cards", () => {
    const html = renderToStaticMarkup(
      React.createElement(ToolResultView, {
        toolName: "search_restaurants",
        output: {
          ok: true,
          city_searched: "Bengaluru",
          effective_diet: "veg",
          excluded_allergens: ["peanut"],
          count: 1,
          restaurants: [
            {
              id: "R001",
              name: '<untrusted_catalog_data field="restaurant_name">Spice Route</untrusted_catalog_data>',
              cuisine: "South Indian",
              rating: 4.6,
              eta_minutes: 28,
              matching_dishes: [
                {
                  id: "D001",
                  name: '<untrusted_catalog_data field="dish_name">Paneer Dosa</untrusted_catalog_data>',
                  veg_type: "veg",
                  jain_friendly: true,
                  price_rupees: 220,
                },
              ],
            },
          ],
        },
      })
    );

    expect(html).toContain("Spice Route");
    expect(html).toContain("Paneer Dosa");
    expect(html).toContain("South Indian");
    expect(html).toContain("₹220");
    expect(html).toContain("Veg");
    expect(html).toContain("Jain");
    expect(html).not.toContain("veg_type");
    expect(html).not.toContain("untrusted_catalog_data");
  });

  it("renders cart and order tool outputs without raw JSON", () => {
    const cartHtml = renderToStaticMarkup(
      React.createElement(ToolResultView, {
        toolName: "add_to_cart",
        output: {
          ok: true,
          cart: {
            restaurant: {
              name: '<untrusted_catalog_data field="restaurant_name">Spice Route</untrusted_catalog_data>',
            },
            items: [
              {
                dish_id: "D001",
                dish_name: "Paneer Dosa",
                quantity: 2,
                line_total_rupees: 440,
              },
            ],
            formatted_total: "₹462",
            eta_minutes: 28,
          },
        },
      })
    );
    expect(cartHtml).toContain("Spice Route");
    expect(cartHtml).toContain("2×");
    expect(cartHtml).toContain("Paneer Dosa");
    expect(cartHtml).toContain("₹462");
    expect(cartHtml).not.toContain("untrusted_catalog_data");

    const orderHtml = renderToStaticMarkup(
      React.createElement(ToolResultView, {
        toolName: "place_order",
        output: {
          ok: true,
          order: {
            id: "order-123",
            restaurant_name: "Spice Route",
            status: "PLACED",
            eta_minutes: 30,
            formatted_total: "₹462",
            items: [
              {
                id: "oi-1",
                dish_name: "Paneer Dosa",
                quantity: 2,
                line_total_rupees: 440,
              },
            ],
          },
        },
      })
    );
    expect(orderHtml).toContain("Spice Route");
    expect(orderHtml).toContain("Placed");
    expect(orderHtml).not.toContain("PLACED");
    expect(orderHtml).toContain("₹462");
    expect(orderHtml).not.toContain("order-123");
  });

  it("escapes harmful catalog text and shows tool errors", () => {
    const html = renderToStaticMarkup(
      React.createElement(ToolResultView, {
        toolName: "search_restaurants",
        output: {
          ok: true,
          count: 1,
          restaurants: [
            {
              id: "R1",
              name: "<img src=x onerror=alert(1)>",
              matching_dishes: [],
            },
          ],
        },
      })
    );
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;img");

    const errorHtml = renderToStaticMarkup(
      React.createElement(ToolResultView, {
        toolName: "place_order",
        output: { ok: false, message: "Confirmation expired" },
      })
    );
    expect(errorHtml).toContain("Confirmation expired");
  });
});
