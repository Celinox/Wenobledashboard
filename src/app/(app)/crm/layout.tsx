import { CrmTabs } from "./crm-tabs";

export default function CrmLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-border px-8 pt-6">
        <h1 className="font-heading text-2xl font-bold">CRM</h1>
        <CrmTabs />
      </div>
      <div className="flex-1 overflow-y-auto">{children}</div>
    </div>
  );
}
