/**
 * Public API surface. Every symbol lives in `./api/<module>`; this file is a
 * pure barrel so existing `@/lib/api` imports keep working unchanged.
 *
 *   client      ApiError, apiFetch, apiFetchBlob, traceparent/timeout plumbing
 *   system      Hermes + org-chart summaries
 *   logs        container logs/metrics, audit trail, comm feed
 *   approvals   policies, 4-Augen requests, delegation, audit chain
 *   guardian    spend telemetry, budgets, plugin config
 *   watchdog    scanned targets + findings, free-tier tracker
 *   credentials API/provider keys, OmniRoute scopes
 *   usecases    catalog, scouting, rating
 *   research    providers, sources, dossiers
 *   inbox       inbox, CEO inbox, watcher config
 *   showroom    trees, previews, sandbox runner
 *   library     vault, books, memory
 *   agents      profiles + chat
 *   kanban      board, gantt, graph, meta
 *   calendar    events, sources, booking types, ICS
 *   org         hierarchy, role budgets, concurrency
 *   projects    overview + output economics
 */

export { ApiError, apiFetch, apiFetchBlob } from "./api/client";
export type { ApiErrorDetail, ApiRequestOptions } from "./api/client";
export type { HermesProfileSummary, OrgChartResponse } from "./api/system";
export type { ContainerLogsResponse, ContainerMetricsResponse, AuditLogEntry, AuditLogResponse, AuditVerifyResponse, CommFeedItem, CommFeedResponse } from "./api/logs";
export type { ApprovalPolicy, ApprovalPoliciesResponse, ApprovalPolicyUpdateResult, ApprovalPolicyUpdateResponse, ApprovalRequestStatus, ApprovalRequestItem, ApprovalRequestsResponse, ApprovalActionResult, ApprovalActionResponse, DelegationSettings, DelegationResponse, DelegationSetResponse, AuditChainEntry, AuditChainResponse, AuditIntegrity } from "./api/approvals";
export type { GuardianTimeframe, GuardianModelUsage, GuardianProfileUsage, GuardianSessionUsage, GuardianTrendPoint, GuardianStats, GuardianBudget, GuardianLimits, GuardianPlugin, GuardianConfig, GuardianConfigSaveRequest, GuardianConfigSaveResponse, GuardianPluginToggleRequest, GuardianPluginToggleResponse, GuardianPluginConfigValue, GuardianPluginConfig, GuardianPluginConfigResponse, GuardianCacheClearResponse } from "./api/guardian";
export type { WatchdogTarget, WatchdogFinding, WatchdogConfig, WatchdogConfigSaveResponse, WatchdogRunNowResponse, WatchdogDispatchResponse, FreeTierTier, FreeTierModel, FreeTierSourceStatus, FreeTierTrackerLink, FreeTierConfig, FreeTierCounts, FreeTierRemovedItem, FreeTierSnapshot } from "./api/watchdog";
export type { ApiKeyScope, ApiKeyScopeDef, ApiKeyScopesResponse, ApiKeyRecord, ApiKeysResponse, ApiKeyCreateRequest, ApiKeyWriteResult, ApiKeyWriteResponse, ApiKeyRevokeResponse, ProviderKeyEntry, ProviderKeysResponse, ProviderKeySetRequest, ProviderKeySetResponse, ProviderKeyRevokeResponse, OmniRouteScopeRequest, OmniRouteScopeResponse } from "./api/credentials";
export type { UsecaseRatingOrigin, UsecaseSource, UsecaseEntry, UsecaseScope, UsecaseQueryParams, UsecaseQueryResponse, UsecaseSourcesResponse, UsecaseSourceResponse, UsecaseScoutStats, UsecaseScoutResponse, UsecaseUrlResponse, UsecaseRateResponse, UsecaseDiscardResponse, UsecaseEntryDeleteResponse } from "./api/usecases";
export type { ResearchProvider, ResearchProvidersResponse, ResearchSource, ResearchTrustTier, ResearchSourcesResponse, ResearchDossierEntry, ResearchHistoryResponse, ResearchRunRequest, ResearchQualityGate, ResearchRunResponse, ResearchDossierResponse, ResearchRoleEntry } from "./api/research";
export type { InboxChannel, InboxItem, InboxItemsResponse, InboxFileResponse, InboxEmailSyncResponse, CeoInboxPriority, CeoInboxTelegramAck, CeoInboxMessage, CeoInboxMessagesResponse, CeoInboxSubmitRequest, CeoInboxSubmitResponse, InboxWatcherConfig, InboxWatcherConfigResponse, InboxWatcherScanResponse } from "./api/inbox";
export type { ShowroomSection, ShowroomFileEntry, ShowroomProject, ShowroomTreeResponse, ShowroomFileContentResponse, ShowroomReportEntry, ShowroomReportsResponse, ShowroomReportContentResponse, ShowroomAppEntry, ShowroomAppsResponse, ShowroomActionResult, ShowroomRunCodeRequest, ShowroomRunCodeResponse } from "./api/showroom";
export type { VaultNode, VaultTreeResponse, VaultFileResponse, LibraryBookEntry, LibraryBooksResponse, LibraryBookContentResponse, LibraryIngestItem, LibraryUploadItem, LibraryUploadResponse, LibraryIngestResponse, MemoryStatsResponse, MemoryConsolidateResponse, MemoryEvictResponse } from "./api/library";
export type { AgentProfile, AgentProfileListResponse, AgentProfileSaveResponse, AgentProfileStatusResponse, AgentProfileModelResponse, AgentProfileFavoriteResponse, AgentProfileAvatarResponse, AgentProfileDeleteResponse, ChatSessionSummary, ChatSessionsResponse, ChatStoredMessage, ChatMessagesResponse, ChatUploadResponse, ChatRenameResponse, ChatStreamRequestBody } from "./api/agents";
export type { KanbanTask, KanbanDecision, KanbanQualityReview, KanbanComment, KanbanEvent, KanbanBoardResponse, KanbanArchivedResponse, KanbanTaskDetailResponse, KanbanStatsResponse, KanbanGanttItem, KanbanGanttResponse, KanbanGraphNode, KanbanGraphEdge, KanbanGraphResponse, KanbanBulkResponse, KanbanBulkUndoResponse, KanbanStatusUpdateResponse, KanbanCreateTaskResponse, KanbanApproveResponse, KanbanQualityReviewResponse, KanbanHitlResponse, KanbanMetaResponse } from "./api/kanban";
export type { CalendarEvent, CalendarEventsResponse, CalendarEventResponse, CalendarEventDeleteResponse, CalendarEventCreatePayload, CalendarEventUpdatePayload, CalendarQuickAddPayload, CalendarFocusSlot, CalendarFocusSlotsResponse, CalendarSource, CalendarSourcesResponse, CalendarSourceResponse, CalendarSourceDeleteResponse, CalendarSourceSyncResponse, CalendarSourcePayload, CalendarBookingType, CalendarBookingTypesResponse, CalendarBookingTypeResponse, CalendarBookingTypeDeleteResponse, CalendarBookingTypePayload, CalendarIcsImportPayload, CalendarIcsImportResponse, CalendarConflictResponse, CalendarFreeBusyResponse, CalendarPublicBookingResponse } from "./api/calendar";
export type { OrgBudgetBrief, OrgChartAgent, OrgChartTeamNode, OrgChartFullResponse, OrgHierarchyNode, OrgHierarchyLink, OrgHierarchyData, OrgHierarchyResponse, OrgHierarchySavePayload, OrgHierarchySaveResponse, OrgHierarchyResetResponse, RoleBudgetUsage, RoleBudgetEntry, RoleBudgetsResponse, RoleBudgetPolicyPayload, RoleBudgetPolicy, RoleBudgetPolicyResponse, ConcurrencySettings, ConcurrencyUpdatePayload, ConcurrencyUpdateResponse } from "./api/org";
export type { ProjectSubtasksSummary, ProjectAssigneeObject, ProjectFilesSummary, ProjectOverviewItem, ProjectCadreOption, ProjectsOverviewResponse, ProjectFolderFile, ProjectFilesResponse, ProjectMetaResponse, ProjectBudget, ProjectBudgetResponse, OutputEconomicsBucket, OutputEconomicsSummary, OutputEconomicsSeriesPoint, OutputEconomicsMeta, OutputEconomicsResponse, OutputEconomicsGroupBy, OutputEconomicsPeriod, OutputEconomicsQuery } from "./api/projects";
