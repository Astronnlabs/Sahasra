/**
 * Single entry point for data access. UI code imports from here only.
 * Every call goes to the SAHAASRA API server (see /backend), which stores data in PostgreSQL.
 */
export { ApiError, PLAN_REQUIRED_EVENT, SESSION_EXPIRED_EVENT } from './api/client';
export { authService, type LoginInput, type MePayload, type PlanPeriod, type ServerWorkspace, type SessionInfo, type SignupInput, type SubscriptionState } from './api/auth';
export { subscriptionService, goToPayU, type BuyablePlan, type PayuForm, type PlanOption, type PlanPaymentRow, type SubscriptionOverview } from './api/subscription';
export {
  dashboardService,
  reportsService,
  gstService,
  assistantService,
  searchService,
  notificationsService,
  ASSISTANT_SUGGESTIONS,
  type SalesRange,
  type Kpi,
  type SeriesPoint,
  type ReportCategory,
  type ReportData,
  type CellFormat,
  type GstInvoiceRow,
  type AssistantReply,
  type DetailMap,
  type Group,
  type ProfitRow,
} from './api/analytics';
export { productsService, catalogServicesService, packagesService, jobCardsService, customersService, vendorsService, type ProductInput, type PackageInput, type JobCardInput, type PartyPayment, type PaymentInput } from './api/catalog';
export { salesService, billStaffService, type BillStaff, purchasesService, expensesService, inventoryService, uploadsService, EXPENSE_CATEGORIES, type CheckoutInput, type PurchaseInput, type ExpenseInput } from './api/transactions';
export { ebillingService, type EBillingState, type BillMessageRow, type TemplateStatus, type VaahakAccount } from './api/ebilling';
export { printJobsService, type PrintJobRecord } from './api/printJobs';
export { SALE_CREATED_EVENT } from './api/saleEvents';
export { employeesService, type AttendanceRow, type EmployeeSalesBill, type EmployeeSalesReport, type EmployeeWithToday } from './api/people';
export { restaurantService, hotelService, salonService, jewelleryService, pharmacyService, publicBookingService, type BookingSettings, type BookingState, type PublicBooking } from './api/industry';
export {
  usersService,
  rolesService,
  auditService,
  ticketsService,
  workspaceService,
  preferencesService,
  billTemplatesService,
  heldBillsService,
  kotDesignService,
  referralsService,
  importService,
  type ImportResult,
  type KotDesign,
  type Referral,
  type ReferralInput,
  type ReferralStatus,
  type WorkspaceDetails,
  type ProfileInput,
  type StoredTemplate,
  type HeldBill,
} from './api/admin';
export {
  tenantsService,
  platformUsersService,
  platformAdminsService,
  platformTicketsService,
  platformStatsService,
  type NewTenantInput,
  type TenantDetailsInput,
  type OwnerLogin,
  type PlatformAdmin,
  type PlatformOverview,
  type GrowthRange,
} from './api/platform';
