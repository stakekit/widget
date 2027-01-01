import plugin from "../../../scripts/oxlint/layout-plugin.ts";
import { root, ruleRunner, tester } from "./rule-tester.ts";

const run = ruleRunner(plugin.rules);

run("no-host-variant-comparison", {
  filename: `${root}src/features/earn/components/page.ts`,
  message:
    "Read a Host Profile capability from Widget Configuration instead of comparing the host variant with a string literal. Only the configuration Module may branch on variant names.",
  valid: [
    "const compact = hostProfile.earnPresentation.compact",
    'const showsAmount = props.variant === "action"',
    'const positions = variant === "positions"',
    'const hidden = translationOverlay === "utila"',
    "const dashboard = dashboardVariant === true",
    'switch (status) {\n  case "zerion":\n    break;\n}',
  ],
  invalid: [
    'const tos = variant === "utila"',
    "const zerion = variant !== 'zerion'",
    'const sort = config.variant === "zerion"',
    'const utila = "utila" === variant',
    'const border = appVariant === "utila"',
    'const host = settings.hostVariant == "default"',
    'switch (variant) {\n  case "zerion":\n    break;\n}',
  ],
  outOfScope: [
    "src/services/config/host-profile.ts",
    "src/generated/api/yield.ts",
  ].map((file) => ({
    code: 'const tos = variant === "utila"',
    filename: `${root}${file}`,
  })),
});

run("no-layout-name-in-logic", {
  filename: `${root}src/features/earn/model/details.ts`,
  message:
    "Logic is Layout-agnostic. Name what the code models, not the Layout that shows it; Layout names belong to `layouts/` and Feature `components/compact` or `components/dashboard`.",
  valid: [
    'const layout: WidgetLayout = "Dashboard"',
    'const grouped = layout === "Compact"',
    'const label = t("earn_details.apy")',
    "const formatted = formatCompactNumber(tvl, locale)",
    'export const formatMeaningfulCompactUsd = () => ""',
    'const categoryGrouping = config.yieldGrouping === "category"',
    "const { condensed } = hostProfile.earnPresentation",
  ],
  invalid: [
    "export const getDashboardPositionDetailsModel = () => null",
    "type DashboardPositionMetricCard = { readonly label: string }",
    "const compactLayoutHeight = 0",
    "const grouping = entry.dashboardVariant",
    "const entry = { dashboardVariant: true }",
    "const { dashboardVariant } = entry",
    "const isCompact = true",
    "export const shouldShowActivityDashboardSplit = () => false",
  ],
  outOfScope: [
    "src/features/earn/components/details.ts",
    "src/layouts/compact/shell.ts",
    "src/app/root.ts",
  ].map((file) => ({
    code: "const isCompact = true",
    filename: `${root}${file}`,
  })),
});

run("no-layout-path-outside-layout-ui", {
  filename: `${root}src/features/earn/dashboard-details.ts`,
  message:
    "A path naming a Layout belongs under a Feature's `components/compact` or `components/dashboard` directory or `src/layouts`. Elsewhere, name the file or directory after what it holds, not the Layout.",
  valid: [],
  invalid: ["export const value = 1"],
  outOfScope: [
    "src/features/earn/details.ts",
    "src/features/earn/components/dashboard/details.ts",
    "src/features/earn/components/compact-details.ts",
    "src/layouts/dashboard/tabs.ts",
    "tests/features/dashboard/details.test.ts",
  ].map((file) => ({
    code: "export const value = 1",
    filename: `${root}${file}`,
  })),
});

tester.run(
  "no-layout-path-outside-layout-ui directories",
  plugin.rules["no-layout-path-outside-layout-ui"],
  {
    valid: [],
    invalid: [
      "src/features/Compact/model/details.ts",
      "src/shared/dashboardParts/row.ts",
      "src/app/compact-root.ts",
      "src/ui/dashboard-gutter.ts",
    ].map((file) => ({
      code: "export const value = 1",
      filename: `${root}${file}`,
      errors: 1,
    })),
  }
);

run("no-layout-read-in-features", {
  filename: `${root}src/features/earn/components/page.ts`,
  message:
    "Features are Layout-agnostic; the root mounts each Layout. Put a Layout-specific screen under `components/compact` or `components/dashboard`, or take a value the Layout supplies.",
  valid: [
    "const variant = config.variant",
    "const { earnPresentation } = config.hostProfile",
    "const shown = mountAnimation.layout",
    "const grouping = widgetConfig.yieldGrouping",
    "const { layout } = props",
  ],
  invalid: [
    'const dashboard = config.layout === "dashboard"',
    "const layout = widgetConfig.layout",
    "const layout = settings.layout",
    "const { layout } = config",
    "const { layout: current } = widgetConfig",
  ],
  outOfScope: [
    "src/app/root.ts",
    "src/layouts/dashboard/tabs.ts",
    "src/services/config/widget-config.ts",
  ].map((file) => ({
    code: "const { layout } = config",
    filename: `${root}${file}`,
  })),
});

run("no-raw-widget-path", {
  filename: `${root}src/features/earn/components/page.ts`,
  message:
    "Define routes and build Widget paths and matchers from the route registry (`services/navigation`) instead of string literals. Only relative `..` redirects and `*` catch-alls may stay literal.",
  valid: [
    "navigate(widgetRoutes.activity.build())",
    "navigation.push(widgetRoutes.positions.build())",
    "router.navigate(-1)",
    'navigate("..")',
    'navigate("../..")',
    "const match = useWidgetRouteMatch(widgetRoutes.positionDetails)",
    'const hex = value.startsWith("0x")',
    "const scoped = account.startsWith(`${chainId}:`)",
    'const root = segment === "/"',
    'const endpoint = HttpClientRequest.get("/v1/yields")',
  ],
  invalid: [
    'navigate("/activity")',
    "navigate(`action/${action.id}`)",
    'router.navigate("/positions", { replace: true })',
    'const match = useMatch("/activity/:actionId/steps")',
    'const match = matchPath("positions/:integrationId/:balanceId", pathname)',
    'const activity = location.pathname.startsWith("/activity")',
    'const borrow = Match.when(startsWith("/borrow"), () => "borrow")',
    'const earn = location.pathname === "/"',
    'const other = "/positions" !== pathname',
    'const earn = Route.make("/earn")',
    "const details = Route.make(path)",
  ],
  outOfScope: [
    "src/services/navigation/routes.ts",
    "src/generated/api/routes.ts",
  ].map((file) => ({
    code: 'navigate("/activity")',
    filename: `${root}${file}`,
  })),
});
