import {
  BarChart3,
  Receipt,
  PieChart,
  CreditCard,
  Repeat,
  Zap,
} from "lucide-react";

// Features Data
export const featuresData = [
  {
    icon: <BarChart3 className="h-8 w-8 text-blue-600" />,
    title: "Advanced Analytics",
    description:
      "Charts of income and expenses by date range and category",
  },
  {
    icon: <Receipt className="h-8 w-8 text-blue-600" />,
    title: "Smart Receipt Scanner",
    description:
      "Extract data automatically from receipts using advanced AI technology",
  },
  {
    icon: <PieChart className="h-8 w-8 text-blue-600" />,
    title: "Budget Planning",
    description: "Set a monthly budget and get an email when you reach 80% of it",
  },
  {
    icon: <CreditCard className="h-8 w-8 text-blue-600" />,
    title: "Multi-Account Support",
    description: "Keep current and savings accounts side by side",
  },
  {
    icon: <Repeat className="h-8 w-8 text-blue-600" />,
    title: "Recurring Transactions",
    description:
      "Schedule daily, weekly, monthly or yearly entries and have them posted for you",
  },
  {
    icon: <Zap className="h-8 w-8 text-blue-600" />,
    title: "Monthly Report",
    description: "Receive a monthly email summary with AI-written suggestions",
  },
];

// How It Works Data
export const howItWorksData = [
  {
    icon: <CreditCard className="h-8 w-8 text-blue-600" />,
    title: "1. Create Your Account",
    description:
      "Get started in minutes with our simple and secure sign-up process",
  },
  {
    icon: <BarChart3 className="h-8 w-8 text-blue-600" />,
    title: "2. Track Your Spending",
    description:
      "Add transactions by hand or scan a receipt to fill in the form",
  },
  {
    icon: <PieChart className="h-8 w-8 text-blue-600" />,
    title: "3. Get Insights",
    description:
      "Review your charts and the AI-written monthly summary",
  },
];
