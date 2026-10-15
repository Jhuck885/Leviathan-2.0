import { AppNav } from '@/components/AppNav';
import { ProjectComponentsPanel } from '@/components/ProjectComponentsPanel';

export default function ComponentsPage() {
  return (
    <div className="min-h-screen bg-[#f0f2f5]">
      <AppNav />
      <main className="max-w-[960px] mx-auto px-3.5 py-6 pb-16">
        <h1 className="text-lg font-bold text-mci-charcoal">Project components</h1>
        <p className="text-sm text-gray-500 mt-0.5 mb-5">
          Import a component list (CSV or XLSX) for a project. Required columns: Manufacturer, Part Number,
          Description, Quantity. Optional: Tag, Section.
        </p>
        <ProjectComponentsPanel />
      </main>
    </div>
  );
}
