import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"

/**
 * Cascade-resolution checks for the base stylesheet.
 *
 * Both suites below inject the real `src/styles.css` into the document and
 * read back `getComputedStyle` — the actual CSS cascade a browser would
 * resolve, not a guess about it from selector text. This is what catches
 * specificity and source-order bugs that reading the CSS text cannot.
 *
 * jsdom does not resolve `var()`/`color-mix()` into a final colour (verified:
 * an element styled with `background: var(--x)` reports
 * `getComputedStyle(el).backgroundColor` as `"rgba(0, 0, 0, 0)"` regardless of
 * what `--x` is set to), so the striping suite substitutes two distinguishable
 * literal colours for the exact `var(--dt-row-stripe)` / `var(--dt-row-hover)`
 * usages before injecting the sheet. That substitution changes nothing about
 * which selector wins — only makes the winner legible to `getComputedStyle`.
 */
const baseStylesheet = readFileSync(resolve(__dirname, "styles.css"), "utf8")

describe("stacking context", () => {
  let styleEl: HTMLStyleElement

  beforeEach(() => {
    styleEl = document.createElement("style")
    styleEl.textContent = baseStylesheet
    document.head.appendChild(styleEl)
  })

  afterEach(() => {
    styleEl.remove()
  })

  /** Builds a bare `.dt-root` and, when given, a direct-child overlay element. */
  const renderRoot = (overlayClassName?: string): HTMLDivElement => {
    const root = document.createElement("div")
    root.className = "dt-root"
    if (overlayClassName) {
      const overlay = document.createElement("div")
      overlay.className = overlayClassName
      root.appendChild(overlay)
    }
    document.body.appendChild(root)
    return root
  }

  it("lifts .dt-root while a FLOATING Columns panel is open", () => {
    // `.dt-panel-floating` is `position: absolute` with no clipping ancestor,
    // so it routinely hangs below a short table — the case the lift was
    // written for, and the one `ColumnPanel` still renders.
    const root = renderRoot("dt-panel dt-panel-floating")
    expect(getComputedStyle(root).zIndex).toBe("1")
    root.remove()
  })

  it("leaves .dt-root alone while the DOCKED panel is open", () => {
    /*
     * The docked panel is in flow inside `.dt-sidebar` and never leaves the
     * card, so there is nothing to lift it over — and lifting the whole table
     * against the rest of the page for a piece of its own furniture would be
     * a side effect nobody asked for. It is also a grandchild rather than a
     * direct child, so both halves of the retargeted rule are exercised here:
     * neither the class nor the `>` combinator matches.
     */
    const root = document.createElement("div")
    root.className = "dt-root"
    const sidebar = document.createElement("div")
    sidebar.className = "dt-sidebar"
    const panel = document.createElement("div")
    panel.className = "dt-panel dt-panel-docked"
    sidebar.appendChild(panel)
    root.appendChild(sidebar)
    document.body.appendChild(root)

    expect(getComputedStyle(root).zIndex).toBe("auto")
    root.remove()
  })

  it("lifts .dt-root while its header menu is open, the same as the Columns panel", () => {
    // HeaderMenu.tsx renders `.dt-menu` as a direct child of `.dt-root`,
    // structurally parallel to ColumnPanel's `.dt-panel` — see
    // DataTable.tsx, where both are siblings inside the root. `.dt-menu` is
    // `position: fixed` and clamped only to the viewport (HeaderMenuPlacement
    // tests), so it routinely extends past its own table's box; without this
    // rule the table sits at the page's default stack level and a later,
    // also-unlifted sibling (e.g. a second table) wins ties by DOM order,
    // covering the menu regardless of the menu's own internal z-index.
    const root = renderRoot("dt-menu")
    expect(getComputedStyle(root).zIndex).toBe("1")
    root.remove()
  })

  it("leaves .dt-root at the page's stack level when neither is open", () => {
    const root = renderRoot()
    expect(getComputedStyle(root).zIndex).toBe("auto")
    root.remove()
  })

  it("lifts .dt-root while a filter popover is open, and paints it above the progress bar", () => {
    // FilterPopover.tsx renders `.dt-filter-popover` as a direct child of
    // `.dt-root`, structurally parallel to the menu and the panel. The lift
    // only orders this table against the page, so the popover also needs a
    // z-index of its own inside the root's single stacking context — without
    // one it paints under the sticky header (3), the pinned header cells (4),
    // the drag indicator (5) and the progress bar (6) it is anchored above.
    const root = renderRoot("dt-filter-popover")
    expect(getComputedStyle(root).zIndex).toBe("1")

    const popover = root.firstElementChild as HTMLElement
    const progress = document.createElement("div")
    progress.className = "dt-progress"
    root.appendChild(progress)

    expect(Number(getComputedStyle(popover).zIndex)).toBeGreaterThan(
      Number(getComputedStyle(progress).zIndex),
    )
    root.remove()
  })
})

describe("striping vs. row-state cascade", () => {
  const STRIPE_COLOR = "rgb(1, 2, 3)"
  const HOVER_COLOR = "rgb(4, 5, 6)"

  let styleEl: HTMLStyleElement

  beforeEach(() => {
    const withLiteralColors = baseStylesheet
      .replaceAll("var(--dt-row-stripe)", STRIPE_COLOR)
      .replaceAll("var(--dt-row-hover)", HOVER_COLOR)
    styleEl = document.createElement("style")
    styleEl.textContent = withLiteralColors
    document.head.appendChild(styleEl)
  })

  afterEach(() => {
    styleEl.remove()
  })

  /** Builds the <table><tbody><tr><td> markup BodyRow.tsx produces for one row. */
  const renderRow = (options: {
    striped: boolean
    expanded: boolean
    parity: "odd" | "even"
  }): { table: HTMLTableElement; cell: HTMLTableCellElement } => {
    const table = document.createElement("table")
    table.className = options.striped ? "dt-table dt-striped" : "dt-table"
    const tbody = document.createElement("tbody")
    const row = document.createElement("tr")
    row.className = options.expanded ? "dt-tr dt-tr-expanded" : "dt-tr"
    row.dataset.parity = options.parity
    const cell = document.createElement("td")
    cell.className = "dt-td"
    row.appendChild(cell)
    tbody.appendChild(row)
    table.appendChild(tbody)
    document.body.appendChild(table)
    return { table, cell }
  }

  it("keeps the expanded tint over striping on an expanded odd row", () => {
    // BodyRow.tsx puts both data-parity="odd" and dt-tr-expanded on the same
    // <tr> whenever an odd-positioned row is expanded — the exact case the
    // striping rule's higher specificity used to win regardless of intent.
    const { table, cell } = renderRow({ striped: true, expanded: true, parity: "odd" })
    expect(getComputedStyle(cell).backgroundColor).toBe(HOVER_COLOR)
    table.remove()
  })

  it("keeps the stripe on a non-expanded odd row (control)", () => {
    const { table, cell } = renderRow({ striped: true, expanded: false, parity: "odd" })
    expect(getComputedStyle(cell).backgroundColor).toBe(STRIPE_COLOR)
    table.remove()
  })

  it("keeps the expanded tint on an expanded even row (control)", () => {
    const { table, cell } = renderRow({ striped: true, expanded: true, parity: "even" })
    expect(getComputedStyle(cell).backgroundColor).toBe(HOVER_COLOR)
    table.remove()
  })
})

/**
 * `<DataTable getRowTone>`: a toned row keeps its band through every state
 * that paints a row's cells — striped, expanded (every parent row of a tree
 * whose rows are open), a pinned cell — so a department's band reads straight
 * across the table. Hover is the one state that outranks it, and jsdom cannot
 * hover, so that half is read off the rule's place in the sheet instead.
 */
describe("row tones vs. row states", () => {
  const STRONG = "rgb(10, 20, 30)"
  const SOFT = "rgb(40, 50, 60)"
  const STRIPE = "rgb(1, 2, 3)"
  const HOVER = "rgb(4, 5, 6)"
  const PINNED = "rgb(7, 8, 9)"

  let styleEl: HTMLStyleElement

  beforeEach(() => {
    styleEl = document.createElement("style")
    styleEl.textContent = baseStylesheet
      .replaceAll("var(--dt-row-strong-bg)", STRONG)
      .replaceAll("var(--dt-row-soft-bg)", SOFT)
      .replaceAll("var(--dt-row-stripe)", STRIPE)
      .replaceAll("var(--dt-row-hover)", HOVER)
      .replaceAll("var(--dt-pinned-bg)", PINNED)
    document.head.appendChild(styleEl)
  })

  afterEach(() => {
    styleEl.remove()
    document.body.replaceChildren()
  })

  /** One body row as BodyRow.tsx renders it, with the tone and states asked for. */
  const toned = (options: { tone: "strong" | "soft"; striped?: boolean; expanded?: boolean; pinned?: boolean }) => {
    const table = document.createElement("table")
    table.className = options.striped ? "dt-table dt-striped" : "dt-table"
    const tbody = document.createElement("tbody")
    const row = document.createElement("tr")
    row.className = options.expanded ? "dt-tr dt-tr-expanded" : "dt-tr"
    row.dataset.parity = "odd"
    row.dataset.dtTone = options.tone
    const cell = document.createElement("td")
    cell.className = options.pinned ? "dt-td dt-pinned" : "dt-td"
    row.appendChild(cell)
    tbody.appendChild(row)
    table.appendChild(tbody)
    document.body.appendChild(table)
    return getComputedStyle(cell).backgroundColor
  }

  it("paints the tone over the stripe, an expanded row's tint and a pinned cell's fill", () => {
    expect(toned({ tone: "strong", striped: true })).toBe(STRONG)
    expect(toned({ tone: "strong", striped: true, expanded: true })).toBe(STRONG)
    expect(toned({ tone: "soft", expanded: true })).toBe(SOFT)
    expect(toned({ tone: "soft", striped: true, pinned: true })).toBe(SOFT)
  })

  it("lets a hovered row say so: the hover rule comes after the tones and ties their weight", () => {
    const strong = baseStylesheet.indexOf('.dt-striped > :where(tbody) > .dt-tr[data-dt-tone="strong"] > .dt-td')
    const soft = baseStylesheet.indexOf('.dt-striped > :where(tbody) > .dt-tr[data-dt-tone="soft"] > .dt-td')
    const hover = baseStylesheet.indexOf(".dt-tr[data-dt-tone]:hover .dt-td")
    expect(Math.min(strong, soft, hover)).toBeGreaterThan(-1)
    expect(hover).toBeGreaterThan(Math.max(strong, soft))
  })
})

/**
 * The README's headline "Styling" recipe (finding #19): every token is
 * declared directly on `.dt-root`, so an override has to match that element,
 * not an ancestor — and, unlike the shadcn preset's `(0,2,0)` selector, the
 * base sheet's own `.dt-root {}` is only `(0,1,0)`, so `.dt-root.dt-root`
 * beats it outright with no load-order dependency to document.
 */
describe("README override recipes", () => {
  let styleEl: HTMLStyleElement

  beforeEach(() => {
    styleEl = document.createElement("style")
    styleEl.textContent = baseStylesheet
    document.head.appendChild(styleEl)
  })

  afterEach(() => styleEl.remove())

  it("is not reached by a rule on an ancestor (the recipe this replaced)", () => {
    const ancestorRule = document.createElement("style")
    ancestorRule.textContent = ".my-app { --dt-header-bg: red; }"
    document.head.appendChild(ancestorRule)

    const wrapper = document.createElement("div")
    wrapper.className = "my-app"
    const root = document.createElement("div")
    root.className = "dt-root"
    wrapper.appendChild(root)
    document.body.appendChild(wrapper)

    // `.dt-root`'s own declaration wins over anything inherited, regardless
    // of the ancestor rule's specificity — this is why the old recipe did
    // nothing, silently, for every host who copied it.
    expect(getComputedStyle(root).getPropertyValue("--dt-header-bg").trim()).toBe("#fafafa")

    wrapper.remove()
    ancestorRule.remove()
  })

  it("overrides the base sheet on the element itself, regardless of load order", () => {
    // Two fresh `<style>` elements per iteration, connected in the stated
    // order and nothing reordered afterwards — jsdom's cascade resolves a tie
    // by connection order, so reusing (or `insertBefore`-ing ahead of) an
    // already-connected sheet would not actually exercise "loads first".
    for (const overrideFirst of [true, false]) {
      const base = document.createElement("style")
      base.textContent = baseStylesheet
      const override = document.createElement("style")
      override.textContent = ".dt-root.dt-root { --dt-header-bg: red; }"

      if (overrideFirst) {
        document.head.appendChild(override)
        document.head.appendChild(base)
      } else {
        document.head.appendChild(base)
        document.head.appendChild(override)
      }

      const root = document.createElement("div")
      root.className = "dt-root"
      document.body.appendChild(root)

      expect(getComputedStyle(root).getPropertyValue("--dt-header-bg").trim()).toBe("red")

      root.remove()
      base.remove()
      override.remove()
    }
  })
})

/**
 * `.dt-menu` is `position: fixed` and placed with `left`/`top`
 * (HeaderMenu.tsx, via `useClampedPlacement`). A `width: auto` box in that
 * combination shrink-to-fits to `containingBlock - left` (CSS2.1 §10.3.7): a
 * clamp that moves the box hands it exactly that much more room, growing it,
 * which re-triggers `useClampedPlacement`'s ResizeObserver, which clamps
 * again — a feedback loop, not a one-time reflow (review finding on
 * useClampedPlacement.ts). jsdom does no layout, so this cannot be caught by
 * measuring a real reflow; it can only be caught by asserting what the box
 * declares.
 *
 * The invariant is that the declared width is *placement-independent*, which
 * is narrower than "not the keyword `auto`": `width: fit-content` is
 * `min(max-content, max(min-content, stretch-fit))` (CSS-SIZING-3), and for a
 * `position: fixed` box with `left` set and `right: auto` the stretch-fit term
 * is `ICB width - left` — the same dependency on `left`, under a different
 * spelling. So each declaration is asserted by value rather than by what it is
 * not, and `fit-content` is the specific spelling that must not come back.
 */
describe(".dt-menu sizing", () => {
  let styleEl: HTMLStyleElement

  beforeEach(() => {
    styleEl = document.createElement("style")
    styleEl.textContent = baseStylesheet
    document.head.appendChild(styleEl)
  })

  afterEach(() => styleEl.remove())

  it("does not leave the menu's width dependent on its own `left`", () => {
    const menu = document.createElement("div")
    menu.className = "dt-menu"
    document.body.appendChild(menu)

    expect(getComputedStyle(menu).width).toBe("max-content")

    menu.remove()
  })

  it("still bounds the menu to the viewport instead of letting it grow unboundedly", () => {
    const menu = document.createElement("div")
    menu.className = "dt-menu"
    document.body.appendChild(menu)

    // jsdom resolves the declared `calc(100vw - 16px)` against its own
    // viewport, so the computed value comes back as a pixel length: the
    // window less the 8px margin `useClampedPlacement` keeps on each side.
    expect(getComputedStyle(menu).maxWidth).toBe(`${window.innerWidth - 16}px`)

    menu.remove()
  })
})

/**
 * Hovering a header must not move anything.
 *
 * The sort chevron and the ⋮ appear on hover, and the room for the ⋮ used to
 * appear with it: `.dt-th:hover .dt-th-inner` added 26px of trailing padding,
 * which slid the label sideways under the pointer and moved the point a long
 * label truncates at — so the text itself changed as the pointer crossed it.
 * A group header, which has no ⋮ at all, moved too.
 *
 * jsdom does not apply `:hover`, so this is read off the sheet: no rule that
 * hover or focus brings in may touch the box, and the room has to be reserved
 * unconditionally instead.
 */
describe("a hovered header", () => {
  /** Every style rule in the sheet, media blocks included. */
  const allRules = (): CSSStyleRule[] => {
    const styleEl = document.createElement("style")
    styleEl.textContent = baseStylesheet
    document.head.appendChild(styleEl)
    const flatten = (rules: CSSRule[]): CSSStyleRule[] =>
      rules.flatMap((rule) =>
        rule.constructor.name === "CSSMediaRule"
          ? flatten([...(rule as CSSMediaRule).cssRules])
          : rule.constructor.name === "CSSStyleRule"
            ? [rule as CSSStyleRule]
            : [],
      )
    const rules = flatten([...(styleEl.sheet?.cssRules ?? [])])
    styleEl.remove()
    return rules
  }

  /** Properties that change an element's own box, and so its neighbours'. */
  const LAYOUT_PROPERTIES = [
    "padding",
    "padding-inline",
    "padding-inline-end",
    "padding-inline-start",
    "padding-left",
    "padding-right",
    "margin",
    "margin-inline",
    "margin-inline-end",
    "width",
    "display",
    "gap",
    "font-size",
  ]

  it("changes no box a header's text is laid out in", () => {
    const offenders = allRules()
      .filter(
        (rule) =>
          rule.selectorText.includes(".dt-th") &&
          (rule.selectorText.includes(":hover") || rule.selectorText.includes(":focus-within")),
      )
      .filter((rule) => LAYOUT_PROPERTIES.some((property) => rule.style.getPropertyValue(property)))
      .map((rule) => rule.selectorText)

    expect(offenders, "a hover rule on a header changes its layout").toEqual([])
  })

  it("reserves the kebab's room in every state, on the headers that have one", () => {
    const styleEl = document.createElement("style")
    styleEl.textContent = baseStylesheet
    document.head.appendChild(styleEl)

    const th = document.createElement("th")
    th.className = "dt-th dt-th-has-menu"
    const inner = document.createElement("div")
    inner.className = "dt-th-inner"
    th.appendChild(inner)
    document.body.appendChild(th)

    // 21px at rest is the room the ⋮ sits in (its 7px inset beside the resize
    // handle plus its 14px target, HeaderTargetSize.test.ts): reserved, so
    // nothing reflows when it fades in.
    expect(getComputedStyle(inner).paddingInlineEnd).toBe("21px")

    /*
     * A header that renders no ⋮ — the selection and row-number columns, and a
     * column too narrow for one — reserves nothing: 0.12.0 reserved the room on
     * every leaf header and clipped the select-all checkbox to 6px.
     */
    th.className = "dt-th"
    expect(getComputedStyle(inner).paddingInlineEnd).not.toBe("42px")
    th.className = "dt-th dt-th-has-menu"

    /*
     * A group header renders no ⋮, so reserving there would push a centred
     * label permanently off centre for a button that never comes. What is
     * asserted is that the reservation does not reach it: jsdom does not
     * expand `.dt-th-inner`'s own `padding-inline: 10px` shorthand into the
     * longhand read here, so the symmetrical value is not legible.
     */
    th.className = "dt-th dt-th-group"
    expect(getComputedStyle(inner).paddingInlineEnd).not.toBe("42px")

    th.remove()
    styleEl.remove()
  })
})

/**
 * The narrow-width fallback, asserted structurally rather than by cascade.
 *
 * jsdom does not evaluate `@media` at all when resolving styles (verified: a
 * `@media (min-width: 100px)` block that plainly matches `window.innerWidth`
 * of 1024 still does not reach `getComputedStyle`), so there is no way to ask
 * it what the sheet computes to at 500px. What CAN be checked, and is what
 * would actually regress, is that the rule exists, at the documented
 * breakpoint, and says the two things the fallback is made of — the OPEN bar
 * overlays the card and its rotated labels turn back the right way up — while
 * saying nothing that would take the closed rail away, since the rail is the
 * only way into the panel at any width.
 */
describe("the side bar's narrow-width fallback", () => {
  /** The `@media (max-width: 640px)` block, as the browser parsed it. */
  const narrowRule = (): CSSMediaRule => {
    const styleEl = document.createElement("style")
    styleEl.textContent = baseStylesheet
    document.head.appendChild(styleEl)
    const rules = [...(styleEl.sheet?.cssRules ?? [])]
    const media = rules.filter(
      (rule): rule is CSSMediaRule =>
        rule.constructor.name === "CSSMediaRule" &&
        (rule as CSSMediaRule).conditionText.includes("max-width"),
    )
    styleEl.remove()
    expect(media, "no max-width media block in the stylesheet").toHaveLength(1)
    return media[0] as CSSMediaRule
  }

  /** That block's declarations for one selector, as a single string. */
  const declarationsFor = (selector: string): string => {
    const match = [...narrowRule().cssRules].find(
      (rule) => rule.constructor.name === "CSSStyleRule" && (rule as CSSStyleRule).selectorText === selector,
    )
    expect(match, `no rule for ${selector} inside the narrow-width block`).toBeDefined()
    return (match as CSSStyleRule).style.cssText
  }

  it("takes effect at the documented breakpoint", () => {
    expect(narrowRule().conditionText).toBe("(max-width: 640px)")
  })

  it("keeps the closed rail, which is the only way into the panel", () => {
    /*
     * It used to be withdrawn here, on the grounds that the toolbar's Columns
     * button was the way in. That button is gone — and it never covered
     * `toolbar={false}` anyway — so a rule hiding the closed bar at this
     * width would leave the panel with no control at all.
     */
    const hides = [...narrowRule().cssRules].filter(
      (rule) =>
        rule.constructor.name === "CSSStyleRule" &&
        (rule as CSSStyleRule).style.display === "none",
    )
    expect(hides, "the narrow-width block hides something").toHaveLength(0)
  })

  it("overlays the card at full width instead of docking, but only once open", () => {
    const sidebar = declarationsFor(".dt-sidebar[data-dt-open]")
    expect(sidebar).toContain("position: absolute")
    // `inset: 0` is the full width and height of the card; a shorthand jsdom
    // may expand, so both spellings are accepted.
    expect(/inset: 0|left: 0/.test(sidebar)).toBe(true)
    expect(declarationsFor(".dt-panel-docked")).toContain("width: auto")
  })

  it("turns the rotated tab labels back to horizontal inside that overlay", () => {
    // The rail is laid across the top of the overlay there, so a label left in
    // `vertical-rl` would read down the page inside a horizontal strip. A
    // CLOSED rail keeps its rotation, because it keeps its docked shape.
    expect(declarationsFor(".dt-sidebar[data-dt-open] .dt-sidebar-tab")).toContain(
      "writing-mode: horizontal-tb",
    )
  })
})

/**
 * Docking's one load-bearing claim: opening a panel NARROWS the table instead
 * of covering it. jsdom does no layout, so it cannot be shown by measuring —
 * but every declaration the claim rests on resolves through the cascade, and
 * each of them is one an innocent-looking edit could undo.
 */
describe("the docked side bar takes width rather than covering", () => {
  let styleEl: HTMLStyleElement

  beforeEach(() => {
    styleEl = document.createElement("style")
    styleEl.textContent = baseStylesheet
    document.head.appendChild(styleEl)
  })

  afterEach(() => styleEl.remove())

  /** The shell's layout: `.dt-root > .dt-main + .dt-sidebar > .dt-panel`. */
  const renderShell = (): { root: HTMLElement; main: HTMLElement; panel: HTMLElement } => {
    const root = document.createElement("div")
    root.className = "dt-root"
    const main = document.createElement("div")
    main.className = "dt-main"
    const sidebar = document.createElement("div")
    sidebar.className = "dt-sidebar"
    const panel = document.createElement("div")
    panel.className = "dt-panel dt-panel-docked"
    sidebar.appendChild(panel)
    root.append(main, sidebar)
    document.body.appendChild(root)
    return { root, main, panel }
  }

  it("lays the root out as a row of the table's column and the bar", () => {
    const { root } = renderShell()
    expect(getComputedStyle(root).display).toBe("flex")
    // `column` here would stack the bar under the table instead of beside it.
    expect(getComputedStyle(root).flexDirection).toBe("row")
    root.remove()
  })

  it("lets the table's column give the width up", () => {
    const { root, main } = renderShell()
    /*
     * A flex item's automatic minimum size is its content, so without this the
     * table would refuse to shrink and the bar would push its last columns out
     * of the card — which looks exactly like the covering this replaced.
     */
    expect(getComputedStyle(main).minWidth).toBe("0px")
    root.remove()
  })

  it("keeps the docked panel in flow, where it can take that width", () => {
    const { root, panel } = renderShell()
    // Absolute or fixed would put it back on top of the table.
    expect(getComputedStyle(panel).position).toBe("static")
    root.remove()
  })
})

describe("a timeline point at a day's start", () => {
  it("stands a tick inside its day, as a dot, rather than 2px into the day before", () => {
    const style = document.createElement("style")
    style.textContent = baseStylesheet
    document.head.appendChild(style)
    const tick = document.createElement("span")
    tick.className = "dt-timeline-item dt-timeline-point dt-timeline-tick dt-timeline-at-start"
    const endTick = document.createElement("span")
    endTick.className = "dt-timeline-item dt-timeline-point dt-timeline-tick"
    document.body.append(tick, endTick)
    expect(getComputedStyle(tick).getPropertyValue("margin-inline-start")).toBe("0px")
    expect(getComputedStyle(endTick).getPropertyValue("margin-inline-start")).toBe("-2px")
    tick.remove()
    endTick.remove()
    style.remove()
  })
})
