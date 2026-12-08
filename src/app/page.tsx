import Link from 'next/link';
import {
  ArrowRight,
  BarChart3,
  BrainCircuit,
  CheckCircle2,
  FileSpreadsheet,
  Layers,
  Lock,
  Mail,
  PackageSearch,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  UploadCloud,
  UsersRound,
} from 'lucide-react';
import { Button } from '@/components/ui/button';

const FEATURES = [
  {
    icon: UploadCloud,
    title: 'Flexible CSV & XLSX Ingestion',
    description:
      'Upload real transaction exports with interactive column mapping, automatic date/number validation, duplicate detection, and downloadable error reports.',
  },
  {
    icon: BarChart3,
    title: 'Real-Time Sales Analytics',
    description:
      'Monitor revenue, orders, average order value, category mix, regional performance, and customer purchase trends with interactive date filtering.',
  },
  {
    icon: TrendingUp,
    title: 'AI Time-Series Forecasting',
    description:
      'Run 7, 30, 60, and 90-day forecasts evaluated via chronological holdout splits with MAE, RMSE, MAPE, and empirical 95% confidence bounds.',
  },
  {
    icon: PackageSearch,
    title: 'Product Demand Prediction',
    description:
      'Spot surging and declining SKUs early with unit velocity comparisons, seasonal indices, and practical inventory planning guidance.',
  },
  {
    icon: UsersRound,
    title: 'RFM Customer Segmentation',
    description:
      'Classify customers into Champions, Loyal Customers, Potential Loyalists, New, At Risk, and Lost segments using Recency, Frequency, and Monetary scores.',
  },
  {
    icon: Sparkles,
    title: 'Grounded AI Recommendations',
    description:
      'Server-side OpenAI insights strictly grounded in verified PostgreSQL metrics, paired with a transparent rule-based fallback.',
  },
];

const USE_CASES = [
  {
    role: 'Retail & E-Commerce Founders',
    summary:
      'Anticipate seasonal demand spikes, protect fast-moving SKU stock levels, and identify high-LTV repeat buyers.',
  },
  {
    role: 'B2B Wholesale & Distributors',
    summary:
      'Compare regional account performance, spot at-risk B2B buyers before churn, and export monthly executive PDF reports.',
  },
  {
    role: 'Finance & RevOps Teams',
    summary:
      'Validate revenue projections with transparent MAE/RMSE backtesting metrics and role-controlled multi-user workspaces.',
  },
];

const PRICING = [
  {
    name: 'Free',
    price: '$0',
    period: '/month',
    description: 'For early teams testing historical forecasting.',
    features: [
      'Up to 2,500 sales rows / month',
      '15 forecast generations / month',
      'RFM customer segmentation',
      'CSV & PDF executive exports',
    ],
    cta: 'Start Free',
    highlighted: false,
  },
  {
    name: 'Starter',
    price: '$49',
    period: '/month',
    description: 'For growing SMBs tracking multi-channel sales.',
    features: [
      'Up to 25,000 sales rows / month',
      '100 forecast runs / month',
      '75 OpenAI insights / month',
      '5 team members with RBAC',
    ],
    cta: 'Get Started',
    highlighted: false,
  },
  {
    name: 'Professional',
    price: '$149',
    period: '/month',
    description: 'For scaling revenue & operations organizations.',
    features: [
      'Up to 250,000 sales rows / month',
      '1,000 forecast runs / month',
      '500 OpenAI insights / month',
      '25 team members & full audit trail',
    ],
    cta: 'Choose Professional',
    highlighted: true,
  },
  {
    name: 'Enterprise',
    price: 'Custom',
    period: '',
    description: 'Dedicated ML workers, custom SLAs, and security.',
    features: [
      'High-volume historical ingestion',
      'Dedicated Python Prophet ML worker',
      'Unlimited workspaces & RBAC',
      'Priority support & custom integrations',
    ],
    cta: 'Contact Sales',
    highlighted: false,
  },
];

const FAQS = [
  {
    q: 'Does SalesPredict AI support messy CSV or Excel column names?',
    a: 'Yes. During import, you preview your actual columns and map them flexibly to Order ID, Date, Product, Category, Quantity, Unit Price, Revenue, Customer, and Region. Invalid or duplicate rows are flagged cleanly and exported in an error report.',
  },
  {
    q: 'How are sales forecasts evaluated for accuracy?',
    a: 'Every forecast splits your historical series chronologically into training and holdout validation windows, reporting real MAE, RMSE, and MAPE metrics alongside 95% confidence bounds.',
  },
  {
    q: 'Is my company sales data isolated from other tenants?',
    a: 'Yes. Every PostgreSQL query, import, forecast, segment, and report enforces company-level authorization on the server using Better Auth sessions and role-based permissions.',
  },
  {
    q: 'What happens if an OpenAI API key is not configured?',
    a: 'SalesPredict AI includes a deterministic rule-based business intelligence engine that generates grounded recommendations from your real PostgreSQL metrics and transparently marks their source.',
  },
];

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-white text-slate-900">
      {/* Top Navbar */}
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-600 text-white shadow-sm">
              <BrainCircuit className="h-5 w-5" />
            </div>
            <div>
              <span className="text-base font-bold tracking-tight text-slate-900">
                SalesPredict AI
              </span>
            </div>
          </Link>

          <nav className="hidden items-center gap-7 text-sm font-medium text-slate-600 md:flex">
            <a href="#features" className="hover:text-slate-900">
              Features
            </a>
            <a href="#how-it-works" className="hover:text-slate-900">
              How It Works
            </a>
            <a href="#use-cases" className="hover:text-slate-900">
              Use Cases
            </a>
            <a href="#pricing" className="hover:text-slate-900">
              Pricing
            </a>
            <a href="#faq" className="hover:text-slate-900">
              FAQ
            </a>
          </nav>

          <div className="flex items-center gap-3">
            <Button variant="ghost" asChild>
              <Link href="/login">Sign In</Link>
            </Button>
            <Button asChild>
              <Link href="/register">Get Started Free</Link>
            </Button>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden bg-[#0b1220] py-20 text-white lg:py-28">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,_var(--tw-gradient-stops))] from-blue-600/25 via-transparent to-transparent" />
        <div className="relative mx-auto grid max-w-7xl items-center gap-12 px-4 sm:px-6 lg:grid-cols-12 lg:px-8">
          <div className="lg:col-span-7">
            <div className="inline-flex items-center gap-2 rounded-full border border-blue-400/30 bg-blue-500/10 px-3.5 py-1 text-xs font-medium text-blue-300">
              <Sparkles className="h-3.5 w-3.5" />
              Understand Your Sales. Predict Your Future. Grow Smarter.
            </div>
            <h1 className="mt-6 text-4xl font-bold tracking-tight text-white sm:text-5xl lg:text-6xl">
              Predict Your Business Future with AI
            </h1>
            <p className="mt-5 max-w-2xl text-lg leading-relaxed text-slate-300">
              Turn historical sales data into intelligent forecasts, customer insights, and business
              growth opportunities.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <Button size="lg" asChild className="bg-blue-600 hover:bg-blue-500">
                <Link href="/register">
                  Get Started Free
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
              <Button
                size="lg"
                variant="outline"
                asChild
                className="border-slate-700 bg-slate-900/70 text-white hover:bg-slate-800 hover:text-white"
              >
                <Link href="/dashboard">Explore Dashboard</Link>
              </Button>
            </div>
            <div className="mt-8 flex flex-wrap items-center gap-6 text-xs text-slate-400">
              <span className="flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-blue-400" />
                Tenant-Isolated PostgreSQL
              </span>
              <span className="flex items-center gap-1.5">
                <Lock className="h-4 w-4 text-blue-400" />
                Role-Based Access Control
              </span>
              <span className="flex items-center gap-1.5">
                <FileSpreadsheet className="h-4 w-4 text-blue-400" />
                CSV & XLSX Column Mapping
              </span>
            </div>
          </div>

          {/* Product Architecture Preview Card */}
          <div className="lg:col-span-5">
            <div className="rounded-2xl border border-slate-800 bg-slate-900/90 p-6 shadow-2xl">
              <div className="flex items-center justify-between border-b border-slate-800 pb-4">
                <div>
                  <p className="text-xs font-medium uppercase tracking-wider text-blue-400">
                    Platform Workflow Preview
                  </p>
                  <p className="mt-0.5 text-sm font-semibold text-white">
                    End-to-End Revenue Intelligence
                  </p>
                </div>
                <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-medium text-emerald-300">
                  Vercel + Neon Ready
                </span>
              </div>

              <div className="mt-5 space-y-3.5">
                {[
                  {
                    step: '01',
                    title: 'Ingest & Validate Datasets',
                    detail: 'Parse CSV/XLSX, map columns, catch duplicates & invalid dates.',
                  },
                  {
                    step: '02',
                    title: 'Time-Series ML & Backtesting',
                    detail: 'Train Holt-Winters & Ridge AR models with MAE / RMSE metrics.',
                  },
                  {
                    step: '03',
                    title: 'RFM & Grounded AI Insights',
                    detail: 'Segment Champions vs At-Risk accounts & export executive PDFs.',
                  },
                ].map((item) => (
                  <div
                    key={item.step}
                    className="flex items-start gap-3.5 rounded-xl border border-slate-800/90 bg-slate-950/60 p-3.5"
                  >
                    <span className="tabular-mono rounded-md bg-blue-600/20 px-2 py-1 text-xs font-semibold text-blue-400">
                      {item.step}
                    </span>
                    <div>
                      <p className="text-sm font-medium text-white">{item.title}</p>
                      <p className="mt-0.5 text-xs text-slate-400">{item.detail}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Product Overview & Features */}
      <section id="features" className="py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-xs font-semibold uppercase tracking-wider text-blue-600">
              Platform Capabilities
            </p>
            <h2 className="mt-2 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
              Everything required to forecast revenue and understand customers
            </h2>
            <p className="mt-3 text-base text-slate-600">
              Built for operational clarity: every KPI, forecast interval, and AI recommendation is
              computed from your verified historical records.
            </p>
          </div>

          <div className="mt-14 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((feat) => {
              const Icon = feat.icon;
              return (
                <div
                  key={feat.title}
                  className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm transition-shadow hover:shadow-md"
                >
                  <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="mt-4 text-lg font-semibold text-slate-900">{feat.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">{feat.description}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="border-y border-slate-200 bg-slate-50 py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-wider text-blue-600">
              How It Works
            </p>
            <h2 className="mt-2 text-3xl font-bold tracking-tight text-slate-900">
              From spreadsheet export to executive forecast in minutes
            </h2>
          </div>

          <div className="mt-12 grid gap-8 md:grid-cols-3">
            {[
              {
                num: '1',
                title: 'Upload & Map Your Sales History',
                body: 'Drop any CSV or Excel workbook. Preview headers, map columns to SalesPredict fields, and review validation errors before saving inside PostgreSQL transactions.',
              },
              {
                num: '2',
                title: 'Analyze Trends & Train Forecasts',
                body: 'Explore revenue by date range, product, category, and region. Run 7 to 90-day forecasts with chronological backtesting and confidence intervals.',
              },
              {
                num: '3',
                title: 'Act on Recommendations & Export Reports',
                body: 'Segment customers via RFM scoring, generate AI recommendations grounded in real numbers, and download PDF or CSV executive reports.',
              },
            ].map((step) => (
              <div
                key={step.num}
                className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm"
              >
                <div className="flex h-9 w-9 items-center justify-center rounded-full bg-blue-600 text-sm font-bold text-white">
                  {step.num}
                </div>
                <h3 className="mt-4 text-lg font-semibold text-slate-900">{step.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">{step.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Business Use Cases */}
      <section id="use-cases" className="py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-xs font-semibold uppercase tracking-wider text-blue-600">
              Business Use Cases
            </p>
            <h2 className="mt-2 text-3xl font-bold tracking-tight text-slate-900">
              Built for modern commercial teams
            </h2>
          </div>

          <div className="mt-12 grid gap-6 md:grid-cols-3">
            {USE_CASES.map((uc) => (
              <div
                key={uc.role}
                className="rounded-xl border border-slate-200 bg-slate-50/70 p-6"
              >
                <Layers className="h-6 w-6 text-blue-600" />
                <h3 className="mt-4 text-lg font-semibold text-slate-900">{uc.role}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">{uc.summary}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Pricing Plans */}
      <section id="pricing" className="border-y border-slate-200 bg-slate-50 py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-xs font-semibold uppercase tracking-wider text-blue-600">
              Pricing Plans
            </p>
            <h2 className="mt-2 text-3xl font-bold tracking-tight text-slate-900">
              Predictable SaaS plans that scale with your data
            </h2>
          </div>

          <div className="mt-12 grid gap-6 md:grid-cols-2 lg:grid-cols-4">
            {PRICING.map((plan) => (
              <div
                key={plan.name}
                className={`flex flex-col rounded-2xl border p-6 shadow-sm ${
                  plan.highlighted
                    ? 'border-blue-600 bg-white ring-2 ring-blue-600/20'
                    : 'border-slate-200 bg-white'
                }`}
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-semibold text-slate-900">{plan.name}</h3>
                  {plan.highlighted && (
                    <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-700">
                      Popular
                    </span>
                  )}
                </div>
                <div className="mt-4 flex items-baseline gap-1">
                  <span className="text-3xl font-bold text-slate-900">{plan.price}</span>
                  {plan.period && <span className="text-sm text-slate-500">{plan.period}</span>}
                </div>
                <p className="mt-2 text-sm text-slate-600">{plan.description}</p>

                <ul className="mt-6 flex-1 space-y-2.5 text-sm text-slate-600">
                  {plan.features.map((f) => (
                    <li key={f} className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>

                <Button
                  className="mt-6 w-full"
                  variant={plan.highlighted ? 'default' : 'outline'}
                  asChild
                >
                  <Link href="/register">{plan.cta}</Link>
                </Button>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="py-20">
        <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
          <h2 className="text-center text-3xl font-bold tracking-tight text-slate-900">
            Frequently Asked Questions
          </h2>
          <div className="mt-10 grid gap-6 md:grid-cols-2">
            {FAQS.map((item) => (
              <div key={item.q} className="rounded-xl border border-slate-200 bg-white p-6">
                <h3 className="text-base font-semibold text-slate-900">{item.q}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">{item.a}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Contact Section */}
      <section id="contact" className="bg-[#0b1220] py-16 text-white">
        <div className="mx-auto flex max-w-5xl flex-col items-center justify-between gap-6 px-4 text-center sm:px-6 md:flex-row md:text-left lg:px-8">
          <div>
            <h2 className="text-2xl font-bold">Ready to turn historical sales into foresight?</h2>
            <p className="mt-2 text-sm text-slate-300">
              Launch a free company workspace or reach out to our solutions engineering team.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button asChild className="bg-blue-600 hover:bg-blue-500">
              <Link href="/register">Create Free Workspace</Link>
            </Button>
            <Button
              variant="outline"
              asChild
              className="border-slate-700 bg-slate-900 text-white hover:bg-slate-800 hover:text-white"
            >
              <a href="mailto:hello@salespredict.ai">
                <Mail className="h-4 w-4" />
                hello@salespredict.ai
              </a>
            </Button>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-slate-200 bg-white py-8">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 text-sm text-slate-500 sm:flex-row sm:px-6 lg:px-8">
          <div className="flex items-center gap-2 font-medium text-slate-700">
            <BrainCircuit className="h-4 w-4 text-blue-600" />
            SalesPredict AI — Understand Your Sales. Predict Your Future. Grow Smarter.
          </div>
          <div className="flex items-center gap-6">
            <Link href="/login" className="hover:text-slate-900">
              Sign In
            </Link>
            <Link href="/register" className="hover:text-slate-900">
              Register
            </Link>
            <Link href="/dashboard" className="hover:text-slate-900">
              Dashboard
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
