import { recommend, type ISODate, type Ledger } from "@engine";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { AiCore } from "./core";
import { DEPARTMENTS, readDepartment } from "./departments";

export default function LandingCore({ ledger, today }: { ledger: Ledger; today: ISODate }) {
  const { t } = useTranslation(), readings = useMemo(() => { const c = { ledger, today, tasks: [], recs: recommend(ledger, today) }; return DEPARTMENTS.map((d) => readDepartment(d, c)); }, [ledger, today]);
  return <AiCore className="mx-auto w-full max-w-md" processing={false} readings={readings} label={t("nx.core")} />;
}
