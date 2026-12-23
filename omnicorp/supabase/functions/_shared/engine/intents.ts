/** What a command wants, which departments that takes, and what each one is asked to do. */
export interface Intent { id: string; label: string; outcome: string; words: string[]; tasks: Record<string, string> }

const LAUNCH_TASKS: Record<string, string> = {
  strategy: "Compare competitors, choose the first market and define how to enter it.",
  rnd: "Check which product has the strongest demand and is feasible.",
  product: "Define the first version, its price and what comes later.",
  procurement: "Compare suppliers and work out unit cost, first order and lead time.",
  legal: "List the registrations, product rules and contracts to settle before launch.",
  marketing: "Plan the launch campaign, its channels and the budget it needs.",
  sales: "Forecast volume and choose the first sales channels.",
  operations: "Check whether current capacity can deliver the plan.",
  logistics: "Plan stock, delivery and customs for the target markets.",
  finance: "Calculate the budget, unit economics and break-even.",
  pm: "Combine all steps into one launch schedule with a critical path.",
  ceo: "Review the plan and recommend whether to go ahead.",
};
const pick = (...k: string[]) => Object.fromEntries(k.map((x) => [x, LAUNCH_TASKS[x]]));

export const INTENTS: Intent[] = [
  {
    id: "launch_company", label: "Launch a company or brand", outcome: "A business launch plan with budget, market entry and schedule.",
    words: ["launch a company", "new company", "start a company", "start a business", "new business", "business launch", "launch an international", "launch a brand", "new brand", "clothing brand", "fashion brand", "electronics company", "startup", "sirket kur", "launch * brand", "launch * company", "start * company", "start * brand", "create * company", "create * brand", "build * brand", "open * shop", "open * store", "yeni * marka", "marka * kur", "yeni * sirket", "sirket * kur", "yeni sirket", "yeni bir sirket", "marka kur", "marka olustur", "yeni marka", "yeni bir marka", "is kurmak", "international electronics"],
    tasks: { ...LAUNCH_TASKS, hr: "Work out which roles the new company needs and what they cost." },
  },
  {
    id: "launch_product", label: "Launch a product", outcome: "A product launch plan with price, suppliers, campaign and break-even.",
    words: ["launch a new product", "launch a product", "product launch", "new product", "launch our", "launch the", "launch", "urun lansman", "launch * product", "yeni * urun", "yeni urun", "yeni bir urun", "lansman", "piyasaya sur"],
    tasks: { ...pick("rnd", "product", "procurement", "legal", "marketing", "sales", "logistics", "finance", "pm", "ceo"), quality: "Define the tests and estimate the cost of returns.", strategy: "Compare competing products and set the price range." },
  },
  {
    id: "business_plan", label: "Write a business plan", outcome: "A business plan with goals, budget and main risks.",
    words: ["business plan", "is plani", "yearly plan", "annual plan", "yillik plan"],
    tasks: { ...pick("strategy", "product", "marketing", "sales", "operations", "legal", "finance", "pm", "ceo"), hr: "Work out which roles the plan needs and what they cost." },
  },
  {
    id: "expansion", label: "Enter a new market", outcome: "A market entry plan with costs, rules and first steps.",
    words: ["enter the", "new market", "expand", "expansion", "international", "abroad", "yeni pazar", "yurt disi", "genisle", "pazara gir"],
    tasks: { ...pick("strategy", "legal", "marketing", "sales", "logistics", "finance", "pm", "ceo") },
  },
  {
    id: "reduce_costs", label: "Reduce expenses", outcome: "A list of savings with their monthly value.",
    words: ["reduce expense", "reduce cost", "cut cost", "cut expense", "save money", "lower cost", "reduce spending", "lower our cost", "cost reduction", "reduce * expense", "reduce * cost", "cut * cost", "gider * azalt", "maliyet * dusur", "giderleri azalt", "gideri azalt", "maliyetleri dusur", "maliyeti dusur", "masraf", "tasarruf"],
    tasks: {
      accounting: "Show where the money goes and which records are missing.", procurement: "Find cheaper suppliers for what we already buy.",
      it: "Find software and seats we pay for but do not use.", marketing: "Find campaigns that cost more than they bring in.",
      operations: "Find the steps that waste time or capacity.", finance: "Add up the savings and check their effect on profit.", ceo: "Decide which savings to make first.",
    },
  },
  {
    id: "profitability", label: "Increase profit", outcome: "The strongest levers for profit, with their value.",
    words: ["profitab", "increase profit", "more profit", "margin", "karlilik", "karliligi", "kari artir", "karimizi"],
    tasks: {
      accounting: "Show where the money goes and which invoices are unpaid.", data: "Find the measures that explain the change in profit.",
      procurement: "Find cheaper suppliers for what we already buy.", marketing: "Compare what each channel costs and earns.",
      sales: "Find the deals most likely to add revenue soon.", operations: "Find the bottleneck that limits output.",
      finance: "Analyse margins and add up the possible gains.", ceo: "Choose the first two actions.",
    },
  },
  {
    id: "analyze", label: "Analyse the company", outcome: "A review of the company with its main strengths and problems.",
    words: ["analyze my", "analyse my", "analyze our", "analyse our", "analyze the company", "business review", "how is my company", "how are we doing", "company report", "health check", "sirketimi analiz", "sirketi analiz", "isletmemi analiz", "durum analizi"],
    tasks: {
      finance: "Analyse revenue, margins and cash.", accounting: "Check open invoices and expense categories.", sales: "Review the pipeline and forecast.",
      marketing: "Compare what each channel costs and earns.", support: "Find what customers complain about.", operations: "Find the bottleneck that limits output.",
      data: "Find trends and missed targets.", ceo: "Name the most important decision.",
    },
  },
  {
    id: "marketing", label: "Plan marketing", outcome: "A campaign plan with channels, budget and measures.",
    words: ["marketing plan", "marketing strategy", "marketing campaign", "campaign", "advertis", "social media", "brand awareness", "pazarlama plani", "pazarlama stratejisi", "kampanya", "reklam", "sosyal medya"],
    tasks: { marketing: "Plan the campaign, its channels and the budget it needs.", strategy: "Show how competitors position themselves.", support: "Tell Marketing what customers say.", finance: "Check the campaign budget against cash and margin." },
  },
  {
    id: "sales", label: "Grow sales", outcome: "Actions that move the pipeline and a forecast.",
    words: ["increase * sales", "satis * artir", "increase sales", "grow sales", "more customers", "sales plan", "sales strategy", "pipeline", "sales forecast", "satislari artir", "satis plani", "daha fazla musteri", "musteri bul"],
    tasks: { sales: "Review the pipeline, forecast it and list the next actions.", marketing: "Show which channels bring customers at the lowest cost.", data: "Find trends in sales and conversion." },
  },
  {
    id: "hiring", label: "Hire people", outcome: "A hiring plan with roles and cost.",
    words: ["hire", "hiring", "recruit", "job description", "ise al", "personel al", "calisan al"],
    tasks: { hr: "Define the roles, their cost and the hiring order.", finance: "Check whether the budget covers the new roles.", legal: "List the employment law points to check." },
  },
  {
    id: "legal", label: "Check legal matters", outcome: "A checklist of legal points and contracts to act on.",
    words: ["contract", "compliance", "legal risk", "legal review", "gdpr", "kvkk", "trademark", "sozlesme", "hukuki", "yasal"],
    tasks: { legal: "Check contracts and list what a lawyer has to review." },
  },
  {
    id: "security", label: "Improve security", outcome: "Ranked security risks and measures.",
    words: ["cybersecurity", "security audit", "security risk", "data breach", "hacked", "phishing", "siber guvenlik", "guvenlik acig", "guvenlik denetim"],
    tasks: { security: "Rank the open risks and say what to fix first.", it: "Check backups and critical systems." },
  },
  {
    id: "quality", label: "Improve quality", outcome: "Defect causes and a test plan.",
    words: ["quality problem", "defect", "improve quality", "quality control", "kalite sorun", "kaliteyi", "kalite kontrol", "kusur"],
    tasks: { quality: "Find the main defect causes and define tests.", support: "Show which defects customers report.", procurement: "Check whether suppliers cause the defects." },
  },
  {
    id: "supply", label: "Improve supply and delivery", outcome: "Reorder points, supplier choice and delivery actions.",
    words: ["supplier", "inventory", "supply chain", "out of stock", "delivery problem", "late deliver", "warehouse", "tedarik", "stok", "teslimat"],
    tasks: { procurement: "Compare suppliers on price, quality and speed.", logistics: "Check stock, reorder points and delivery.", operations: "Check the effect on capacity." },
  },
  {
    id: "support", label: "Improve customer service", outcome: "Common complaints, their causes and fixes.",
    words: ["complain", "customer satisfaction", "customer service", "support ticket", "churn", "sikayet", "musteri memnuniyet", "musteri hizmet"],
    tasks: { support: "Sort the complaints and find the common cause.", quality: "Check whether defects cause the complaints.", logistics: "Check whether deliveries cause the complaints." },
  },
  {
    id: "pr", label: "Communicate publicly", outcome: "A statement ready for approval.",
    words: ["press release", "announce", "crisis", "reputation", "basin bulteni", "duyuru", "kriz", "itibar"],
    tasks: { pr: "Prepare the statement and list open media questions.", legal: "Check the statement for legal risks." },
  },
  {
    id: "research", label: "Research a question", outcome: "What is known, what is not, and the next test.",
    words: ["market research", "research", "feasib", "pazar arastir", "arastir", "fizibilite"],
    tasks: { rnd: "Rank the options by demand and feasibility.", strategy: "Compare competitors and openings.", data: "Check what our own numbers say." },
  },
];
/** Used when words point at departments but at no known intent. */
export const GENERAL: Intent = { id: "general", label: "Department request", outcome: "Findings and recommendations from the departments involved.", words: [], tasks: {} };
export const intentById = (id: string) => INTENTS.find((i) => i.id === id) ?? GENERAL;
