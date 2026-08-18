"use client";

import { useState } from "react";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import type { ProfileRow } from "@/lib/crm/queries";
import type { ClientProjectActivityEntry } from "@/lib/client-projects/queries";
import type {
  ClientProject,
  ClientProjectBlocker,
  ClientProjectCustomField,
  ClientProjectDocument,
  ClientProjectMilestone,
  ClientProjectProgress,
  ClientProjectSection,
  ClientProjectTask,
  ClientProjectTaskCustomValue,
  ClientProjectTaskMember,
} from "@/lib/client-projects/types";
import { OverviewTab } from "./overview-tab";
import { DocumentsTab } from "./documents-tab";
import { TasksTab } from "./tasks-tab";
import { MilestonesTab } from "./milestones-tab";
import { TaskDetailSheet } from "./task-detail-sheet";
import { ClientPortalTab } from "./client-portal-tab";
import type { Approval, PortalConfig, PortalMember, TimelineEvent } from "@/lib/portal/types";
import type { ShareableDocument, ShareableMilestone, ShareableTask } from "@/lib/portal/queries";
import type { SupportTicket } from "@/lib/tickets/types";

export function ProjectWorkspace({
  project,
  progress,
  sections,
  tasks,
  documents,
  milestones,
  blockers,
  activity,
  taskMembers,
  customFields,
  customValues,
  tickets,
  profiles,
  currentUserId,
  canViewPortalTab,
  portalConfig,
  portalMembers,
  timelineEvents,
  approvals,
  shareableTasks,
  shareableMilestones,
  shareableDocuments,
}: {
  project: ClientProject;
  progress: ClientProjectProgress;
  sections: ClientProjectSection[];
  tasks: ClientProjectTask[];
  documents: ClientProjectDocument[];
  milestones: ClientProjectMilestone[];
  blockers: ClientProjectBlocker[];
  activity: ClientProjectActivityEntry[];
  taskMembers: ClientProjectTaskMember[];
  customFields: ClientProjectCustomField[];
  customValues: ClientProjectTaskCustomValue[];
  tickets: SupportTicket[];
  profiles: ProfileRow[];
  currentUserId: string;
  canViewPortalTab: boolean;
  portalConfig: PortalConfig | null;
  portalMembers: PortalMember[];
  timelineEvents: TimelineEvent[];
  approvals: Approval[];
  shareableTasks: ShareableTask[];
  shareableMilestones: ShareableMilestone[];
  shareableDocuments: ShareableDocument[];
}) {
  const [openTaskId, setOpenTaskId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState("apercu");
  const [focusSectionId, setFocusSectionId] = useState<string | null>(null);

  function openSection(sectionId: string) {
    setFocusSectionId(sectionId);
    setActiveTab("taches");
  }

  return (
    <>
      <Tabs value={activeTab} onValueChange={(v) => v && setActiveTab(v)}>
        <TabsList>
          <TabsTrigger value="apercu">Vue d&apos;ensemble</TabsTrigger>
          <TabsTrigger value="jalons">Jalons ({milestones.length})</TabsTrigger>
          <TabsTrigger value="documents">Documents importants ({documents.length})</TabsTrigger>
          <TabsTrigger value="taches">Tâches du projet ({tasks.length})</TabsTrigger>
          {canViewPortalTab && <TabsTrigger value="vue-client">Vue client</TabsTrigger>}
        </TabsList>

        <TabsContent value="apercu" className="pt-4">
          <OverviewTab
            project={project}
            progress={progress}
            sections={sections}
            tasks={tasks}
            milestones={milestones}
            documents={documents}
            blockers={blockers}
            activity={activity}
            tickets={tickets}
            onOpenTask={setOpenTaskId}
            onOpenSection={openSection}
          />
        </TabsContent>

        <TabsContent value="jalons" className="pt-4">
          <MilestonesTab projectId={project.id} milestones={milestones} tasks={tasks} profiles={profiles} onOpenTask={setOpenTaskId} />
        </TabsContent>

        <TabsContent value="documents" className="pt-4">
          <DocumentsTab projectId={project.id} documents={documents} />
        </TabsContent>

        <TabsContent value="taches" className="pt-4">
          <TasksTab
            projectId={project.id}
            sections={sections}
            tasks={tasks}
            blockers={blockers}
            taskMembers={taskMembers}
            customFields={customFields}
            customValues={customValues}
            profiles={profiles}
            openTaskId={openTaskId}
            onOpenTask={setOpenTaskId}
            focusSectionId={focusSectionId}
            onFocusSectionHandled={() => setFocusSectionId(null)}
          />
        </TabsContent>

        {canViewPortalTab && (
          <TabsContent value="vue-client" className="pt-4">
            <ClientPortalTab
              projectId={project.id}
              projectName={project.name}
              config={portalConfig}
              members={portalMembers}
              timelineEvents={timelineEvents}
              approvals={approvals}
              tasks={shareableTasks}
              milestones={shareableMilestones}
              documents={shareableDocuments}
            />
          </TabsContent>
        )}
      </Tabs>

      <TaskDetailSheet
        taskId={openTaskId}
        projectId={project.id}
        projectName={project.name}
        sections={sections}
        allTasks={tasks}
        customFields={customFields}
        profiles={profiles}
        currentUserId={currentUserId}
        onOpenChange={(open) => !open && setOpenTaskId(null)}
        onNavigate={setOpenTaskId}
      />
    </>
  );
}
