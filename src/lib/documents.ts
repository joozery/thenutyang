import { getManualExpenseFilter } from './expense-filter';
import connectDB from './mongodb';
import { FinancialDocument } from '@/models/FinancialDocument';

export type DocType      = 'invoice' | 'quote' | 'credit_note' | 'billing_note' | 'payment_note' | 'booking_note';
export type PaymentMethod = 'cash' | 'transfer' | 'credit_card' | 'pending';

// สีประจำชนิดเอกสาร — ใช้ทั้งหน้าเลือกประเภทและหัวใบตอนพิมพ์
export const DOC_TYPE_COLOR: Record<string, string> = {
  quote:        '#15803d', // เขียว (สีเดิมของเทมเพลต) — ใบเสนอราคา
  invoice:      '#2563eb', // น้ำเงิน — ใบเสร็จ/ใบกำกับภาษี
  billing_note: '#9333ea', // ม่วง — ใบแจ้งหนี้
  credit_note:  '#e11d48', // แดงกุหลาบ — ใบลดหนี้
  booking_note: '#d97706', // ส้มอำพัน — ใบจอง
  payment_note: '#4f46e5', // คราม — ใบรับชำระ
};

export type DocItem = {
  productId?:   string; // ผูกกับสินค้าในคลัง (ตัดสต๊อกอัตโนมัติสำหรับ INV/ใบแจ้งหนี้)
  description:  string;
  qty:          number;
  unitPrice:    number;
  discount:     number;
  discountType: 'pct' | 'amt';
  lineTotal:    number;
};

export type DocRow = {
  id:            string;
  docNumber:     string;
  type:          DocType;
  source:        'booking' | 'manual';
  bookingRef:    string;
  relatedDocId:     string;
  relatedDocNumber: string;
  customerName:    string;
  customerPhone:   string;
  customerEmail:   string;
  customerLineId:  string;
  customerCar:     string;
  customerAddress: string;
  customerTaxId:   string;
  customerBranch:  string;
  items:         DocItem[];
  subtotal:      number;
  discountTotal: number;
  vatRate:       number;
  vatAmount:     number;
  grandTotal:    number;
  withholdingTaxRate: number;
  withholdingAmount:  number;
  paymentMethod: PaymentMethod;
  technicianName: string;
  depositAmount:  number;
  costPrice:      number | null;
  status:        string;
  note:          string;
  showPaymentInfo: boolean;
  issuedAt:      string;
  dueDate:       string;
};

export type DocStats = {
  invoiceCountMonth: number;
  invoiceTotalMonth: number;
  unpaidCount:       number;
  pendingQuoteCount: number;
  billingOutstandingCount: number;
  billingOutstandingTotal: number;
  totalIncomeMonth: number;
  totalExpenseMonth: number;
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function normalize(d: any): DocRow {
  return {
    id:            String(d._id),
    docNumber:     d.docNumber     ?? '',
    type:          d.type          ?? 'invoice',
    source:        d.source        ?? 'manual',
    bookingRef:    d.bookingRef    ?? '',
    relatedDocId:     d.relatedDocId ? String(d.relatedDocId) : '',
    relatedDocNumber: d.relatedDocNumber ?? '',
    customerName:    d.customerName    ?? '',
    customerPhone:   d.customerPhone   ?? '',
    customerEmail:   d.customerEmail   ?? '',
    customerLineId:  d.customerLineId  ?? '',
    customerCar:     d.customerCar     ?? '',
    customerAddress: d.customerAddress ?? '',
    customerTaxId:   d.customerTaxId   ?? '',
    customerBranch:  d.customerBranch  ?? '',
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    items: (d.items ?? []).map((item: any) => ({
      productId:    item.productId ? String(item.productId) : undefined,
      description:  item.description  ?? '',
      qty:          item.qty          ?? 0,
      unitPrice:    item.unitPrice    ?? 0,
      discount:     item.discount     ?? 0,
      discountType: (item.discountType === 'amt' ? 'amt' : 'pct') as 'pct' | 'amt',
      lineTotal:    item.lineTotal    ?? 0,
    })),
    subtotal:      d.subtotal      ?? 0,
    discountTotal: d.discountTotal ?? 0,
    vatRate:       d.vatRate       ?? 7,
    vatAmount:     d.vatAmount     ?? 0,
    grandTotal:    d.grandTotal    ?? 0,
    withholdingTaxRate: d.withholdingTaxRate ?? 0,
    withholdingAmount:  d.withholdingAmount  ?? 0,
    paymentMethod: d.paymentMethod ?? 'pending',
    technicianName: d.technicianName ?? '',
    depositAmount:  d.depositAmount  ?? 0,
    costPrice:      d.costPrice != null ? d.costPrice : null,
    status:        d.status        ?? '',
    note:          d.note          ?? '',
    showPaymentInfo: d.showPaymentInfo ?? false,
    issuedAt:      d.issuedAt instanceof Date ? d.issuedAt.toISOString() : String(d.issuedAt ?? ''),
    dueDate:       d.dueDate  instanceof Date ? d.dueDate.toISOString()  : String(d.dueDate  ?? ''),
  };
}

export interface DocumentListOptions {
  page?: number;
  pageSize?: number;
  search?: string;
  type?: string;
  status?: string;
  vat?: string;
  dateFrom?: string;
  dateTo?: string;
}

export interface DocumentListResult {
  docs: DocRow[];
  summaryDocs: Array<Pick<DocRow, 'type' | 'grandTotal' | 'costPrice' | 'items'>>;
  summaryTotals: { totalRevenue: number; totalCost: number; invoiceCount: number };
  totalItems: number;
  page: number;
  pageSize: number;
}

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export async function getDocuments(options: DocumentListOptions = {}): Promise<DocumentListResult> {
  await connectDB();

  const pageSize = Math.max(1, Math.min(options.pageSize ?? 20, 100_000));
  const requestedPage = Math.max(1, options.page ?? 1);
  const query: Record<string, unknown> = {};

  if (options.type) query.type = options.type;
  if (options.status) query.status = options.status;
  if (options.vat === 'vat') query.vatAmount = { $gt: 0 };
  if (options.vat === 'novat') query.vatAmount = { $lte: 0 };

  if (options.dateFrom || options.dateTo) {
    query.issuedAt = {
      ...(options.dateFrom ? { $gte: new Date(`${options.dateFrom}T00:00:00`) } : {}),
      ...(options.dateTo ? { $lte: new Date(`${options.dateTo}T23:59:59.999`) } : {}),
    };
  }

  const search = options.search?.trim();
  if (search) {
    const regex = new RegExp(escapeRegex(search), 'i');
    const searchOr: Record<string, unknown>[] = [
      { docNumber: regex },
      { customerName: regex },
      { customerPhone: regex },
      { customerCar: regex },
    ];
    const numericText = search.replace(/[,฿\s]/g, '');
    const numericSearch = Number(numericText);
    if (Number.isFinite(numericSearch)) {
      if (/^\d+$/.test(numericText)) {
        // Match amount prefixes too: searching "580" should find 5800.
        for (let extraDigits = 0; extraDigits <= 6; extraDigits += 1) {
          const multiplier = 10 ** extraDigits;
          searchOr.push({
            grandTotal: {
              $gte: numericSearch * multiplier,
              $lt: (numericSearch + 1) * multiplier,
            },
          });
        }
      } else {
        searchOr.push({ grandTotal: numericSearch });
      }
    }
    query.$or = searchOr;
  }

  const [totalItems, docs, summaryTotals, summaryDocs] = await Promise.all([
    FinancialDocument.countDocuments(query),
    FinancialDocument.find(query)
      .sort({ createdAt: -1 })
      .skip((requestedPage - 1) * pageSize)
      .limit(pageSize)
      .lean(),
    FinancialDocument.aggregate([
      { $match: query },
      {
        $group: {
          _id: null,
          totalRevenue: { $sum: { $cond: [{ $eq: ['$type', 'invoice'] }, '$grandTotal', 0] } },
          totalCost: { $sum: { $cond: [{ $and: [{ $eq: ['$type', 'invoice'] }, { $ne: ['$costPrice', null] }] }, '$costPrice', 0] } },
          invoiceCount: { $sum: { $cond: [{ $eq: ['$type', 'invoice'] }, 1, 0] } },
        },
      },
    ]),
    // Only invoices without a saved cost need the legacy product-description fallback.
    FinancialDocument.find({ ...query, type: 'invoice', costPrice: null })
      .select('type grandTotal costPrice items')
      .lean(),
  ]);

  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const page = Math.min(requestedPage, totalPages);
  const pageDocs = page === requestedPage
    ? docs
    : await FinancialDocument.find(query)
        .sort({ createdAt: -1 })
        .skip((page - 1) * pageSize)
        .limit(pageSize)
        .lean();

  return {
    docs: pageDocs.map(normalize),
    summaryDocs: summaryDocs.map(normalize),
    totalItems,
    summaryTotals: {
      totalRevenue: summaryTotals[0]?.totalRevenue ?? 0,
      totalCost: summaryTotals[0]?.totalCost ?? 0,
      invoiceCount: summaryTotals[0]?.invoiceCount ?? 0,
    },
    page,
    pageSize,
  };
}

export async function getDocumentById(id: string): Promise<DocRow | null> {
  await connectDB();
  try {
    const doc = await FinancialDocument.findById(id).lean();
    return doc ? normalize(doc) : null;
  } catch {
    return null;
  }
}

// ใช้หาใบเสนอราคาจากเลขที่การจอง (orderRef) — สำหรับหน้าพิมพ์/PDF ที่ลูกค้าเข้าถึงได้เอง ไม่ต้องผ่านแอดมิน
export async function getDocumentByBookingRef(orderRef: string): Promise<DocRow | null> {
  await connectDB();
  const doc = await FinancialDocument.findOne({ bookingRef: orderRef }).sort({ createdAt: -1 }).lean();
  return doc ? normalize(doc) : null;
}

export async function getDocStats(): Promise<DocStats> {
  await connectDB();
  const manualExpenseFilter = await getManualExpenseFilter();
  const now        = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const { Income } = await import('@/models/Income');
  const { Expense } = await import('@/models/Expense');
  const { PurchaseOrder } = await import('@/models/PurchaseOrder');
  const { Payslip } = await import('@/models/Payslip');

  const [monthInvoices, unpaidCount, pendingQuoteCount, outstandingBillingNotes, paymentSums, monthIncomes, monthExpenses, monthPO, monthPayslip] = await Promise.all([
    FinancialDocument.find({ type: 'invoice', issuedAt: { $gte: monthStart } }).select('grandTotal').lean(),
    FinancialDocument.countDocuments({ type: 'invoice', status: 'unpaid' }),
    FinancialDocument.countDocuments({ type: 'quote',   status: 'pending_approval' }),
    FinancialDocument.find({ type: 'billing_note', status: { $in: ['unpaid', 'partial'] } }).select('_id grandTotal').lean(),
    FinancialDocument.aggregate([
      { $match: { type: 'payment_note' } },
      { $group: { _id: '$relatedDocId', paid: { $sum: '$grandTotal' } } },
    ]),
    Income.aggregate([
      { $match: { incomeDate: { $gte: monthStart } } },
      { $group: { _id: null, total: { $sum: '$amount' } } }
    ]),
    Expense.aggregate([
      { $match: { ...manualExpenseFilter, expenseDate: { $gte: monthStart } } },
      { $group: { _id: null, total: { $sum: '$amount' } } }
    ]),
    PurchaseOrder.aggregate([
      { $match: { status: 'received', paymentStatus: { $in: ['partial', 'paid'] }, paymentDate: { $gte: monthStart } } },
      { $group: { _id: null, total: { $sum: '$amountPaid' } } }
    ]),
    Payslip.aggregate([
      { $match: { status: 'paid', paidAt: { $gte: monthStart } } },
      { $group: { _id: null, total: { $sum: '$netPay' } } }
    ])
  ]);

  const paidMap = new Map(paymentSums.map((p) => [String(p._id), p.paid as number]));
  const billingOutstandingTotal = outstandingBillingNotes.reduce(
    (sum, b) => sum + ((b.grandTotal as number) - (paidMap.get(String(b._id)) ?? 0)),
    0
  );

  return {
    invoiceCountMonth: monthInvoices.length,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    invoiceTotalMonth: monthInvoices.reduce((s: number, d: any) => s + (d.grandTotal ?? 0), 0),
    unpaidCount,
    pendingQuoteCount,
    billingOutstandingCount: outstandingBillingNotes.length,
    billingOutstandingTotal,
    totalIncomeMonth: monthIncomes[0]?.total ?? 0,
    totalExpenseMonth: (monthExpenses[0]?.total ?? 0) + (monthPO[0]?.total ?? 0) + (monthPayslip[0]?.total ?? 0),
  };
}

export async function generateDocNumber(type: DocType): Promise<string> {
  const PREFIX = { invoice: 'INV', quote: 'QT', credit_note: 'CR', billing_note: 'BN', payment_note: 'PN', booking_note: 'RES' }[type];
  const year    = new Date().getFullYear();
  const pattern = new RegExp(`^${PREFIX}-${year}-`);
  const last    = await FinancialDocument.findOne({ docNumber: pattern }).sort({ docNumber: -1 }).lean() as { docNumber: string } | null;
  const seq     = last ? parseInt(last.docNumber.split('-').pop() ?? '0', 10) + 1 : 1;
  return `${PREFIX}-${year}-${String(seq).padStart(4, '0')}`;
}
