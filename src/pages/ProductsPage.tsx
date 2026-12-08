import React, { useMemo, useState } from 'react';
import {
  Plus,
  Search,
  Edit2,
  Eye,
  Power,
  QrCode,
  Camera,
  Upload,
  SlidersHorizontal,
  X,
  Package,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useWmsData } from '../contexts/WmsDataContext';
import { useToast } from '../contexts/ToastContext';
import {
  PRODUCT_TYPE_LABELS,
  Product,
  ProductType,
} from '../types/wms';
import {
  executeStockAdjustment,
  saveProduct,
  uploadFileToStorage,
} from '../services/wmsService';
import { formatThaiFirebaseError } from '../firebase/errorHandler';
import { formatCurrency, formatNumber } from '../utils/formatters';
import { Pagination } from '../components/Pagination';
import { BarcodeLabel } from '../components/BarcodeLabel';
import { BarcodeScannerModal } from '../components/BarcodeScannerModal';
import { ConfirmDialog } from '../components/ConfirmDialog';

const PAGE_SIZE = 12;

export function ProductsPage() {
  const { userProfile, isAdmin } = useAuth();
  const {
    products,
    categories,
    inventory,
    accessibleWarehouses,
    locations,
    settings,
  } = useWmsData();
  const { showToast } = useToast();

  const canManage = Boolean(isAdmin || userProfile?.permissions.canManageProducts);
  const canAdjust = Boolean(isAdmin || userProfile?.permissions.canAdjustStock);

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [page, setPage] = useState(1);
  const [scannerOpen, setScannerOpen] = useState(false);

  // Add/Edit Modal State
  const [formOpen, setFormOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [productCode, setProductCode] = useState('');
  const [barcode, setBarcode] = useState('');
  const [qrCode, setQrCode] = useState('');
  const [productName, setProductName] = useState('');
  const [description, setDescription] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [productType, setProductType] = useState<ProductType>('Raw Material');
  const [unit, setUnit] = useState(settings.units[0] || 'ชิ้น');
  const [costPrice, setCostPrice] = useState('0');
  const [sellingPrice, setSellingPrice] = useState('0');
  const [minimumStock, setMinimumStock] = useState('10');
  const [imageUrl, setImageUrl] = useState('');
  const [uploadingImg, setUploadingImg] = useState(false);
  const [saving, setSaving] = useState(false);

  // Detail & Label Modal
  const [detailProduct, setDetailProduct] = useState<Product | null>(null);

  // Toggle Status Confirm
  const [toggleTarget, setToggleTarget] = useState<Product | null>(null);

  // Stock Adjustment Modal
  const [adjustTarget, setAdjustTarget] = useState<{
    product: Product;
    warehouseId: string;
    locationId: string;
    currentQty: number;
  } | null>(null);
  const [adjustNewQty, setAdjustNewQty] = useState('0');
  const [adjustReason, setAdjustReason] = useState('');
  const [adjusting, setAdjusting] = useState(false);

  const categoryMap = useMemo(() => {
    const m = new Map<string, string>();
    categories.forEach((c) => m.set(c.categoryId, c.categoryName));
    return m;
  }, [categories]);

  const warehouseMap = useMemo(() => {
    const m = new Map<string, string>();
    accessibleWarehouses.forEach((w) => m.set(w.warehouseId, w.warehouseName));
    return m;
  }, [accessibleWarehouses]);

  const locationMap = useMemo(() => {
    const m = new Map<string, string>();
    locations.forEach((l) => m.set(l.locationId, `${l.locationCode} (${l.locationName})`));
    return m;
  }, [locations]);

  const stockTotalsByProduct = useMemo(() => {
    const m = new Map<string, number>();
    inventory.forEach((inv) => {
      m.set(inv.productId, (m.get(inv.productId) || 0) + inv.quantity);
    });
    return m;
  }, [inventory]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (typeFilter !== 'ALL' && p.productType !== typeFilter) return false;
      if (categoryFilter !== 'ALL' && p.categoryId !== categoryFilter) return false;
      if (statusFilter !== 'ALL' && p.status !== statusFilter) return false;
      if (q) {
        const hay = `${p.productCode} ${p.productName} ${p.barcode} ${p.qrCode}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [products, typeFilter, categoryFilter, statusFilter, search]);

  const pagedProducts = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return filteredProducts.slice(start, start + PAGE_SIZE);
  }, [filteredProducts, page]);

  const openCreateModal = () => {
    setEditingProduct(null);
    const autoCode = `PRD-${Date.now().toString().slice(-6)}`;
    setProductCode(autoCode);
    setBarcode(autoCode);
    setQrCode(autoCode);
    setProductName('');
    setDescription('');
    setCategoryId(categories.find((c) => c.status === 'active')?.categoryId || '');
    setProductType('Raw Material');
    setUnit(settings.units[0] || 'ชิ้น');
    setCostPrice('0');
    setSellingPrice('0');
    setMinimumStock('10');
    setImageUrl('');
    setFormOpen(true);
  };

  const openEditModal = (prod: Product) => {
    setEditingProduct(prod);
    setProductCode(prod.productCode);
    setBarcode(prod.barcode);
    setQrCode(prod.qrCode);
    setProductName(prod.productName);
    setDescription(prod.description || '');
    setCategoryId(prod.categoryId);
    setProductType(prod.productType);
    setUnit(prod.unit);
    setCostPrice(String(prod.costPrice));
    setSellingPrice(String(prod.sellingPrice || 0));
    setMinimumStock(String(prod.minimumStock));
    setImageUrl(prod.imageUrl || '');
    setFormOpen(true);
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      showToast('error', 'ไฟล์รูปภาพใหญ่เกินไป', 'กรุณาเลือกไฟล์ขนาดไม่เกิน 5 MB');
      return;
    }
    setUploadingImg(true);
    try {
      const url = await uploadFileToStorage(file, 'products');
      setImageUrl(url);
      showToast('success', 'อัปโหลดรูปสินค้าเรียบร้อย');
    } catch (err) {
      showToast('error', 'ไม่สามารถอัปโหลดรูปภาพได้', formatThaiFirebaseError(err));
    } finally {
      setUploadingImg(false);
    }
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile) return;
    if (!categoryId) {
      showToast('error', 'กรุณาเลือกหมวดหมู่สินค้า (หรือสร้างหมวดหมู่ก่อน)');
      return;
    }

    const dup = products.find(
      (p) =>
        p.productCode.toLowerCase() === productCode.trim().toLowerCase() &&
        p.productId !== editingProduct?.productId
    );
    if (dup) {
      showToast('error', 'รหัสสินค้าซ้ำ', `รหัส ${productCode} ถูกใช้งานแล้วในสินค้า ${dup.productName}`);
      return;
    }

    setSaving(true);
    try {
      await saveProduct(
        {
          productId: editingProduct?.productId,
          productCode: productCode.trim(),
          barcode: barcode.trim() || productCode.trim(),
          qrCode: qrCode.trim() || productCode.trim(),
          productName: productName.trim(),
          description: description.trim(),
          categoryId,
          productType,
          unit: unit.trim(),
          costPrice: Number(costPrice) || 0,
          sellingPrice: Number(sellingPrice) || 0,
          minimumStock: Number(minimumStock) || 0,
          imageUrl: imageUrl.trim(),
          status: editingProduct?.status || 'active',
        },
        { uid: userProfile.uid, displayName: userProfile.displayName },
        editingProduct || undefined
      );
      showToast('success', editingProduct ? 'แก้ไขข้อมูลสินค้าเรียบร้อย' : 'เพิ่มสินค้าใหม่เรียบร้อย');
      setFormOpen(false);
    } catch (err) {
      showToast('error', 'บันทึกสินค้าไม่สำเร็จ', formatThaiFirebaseError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmToggleStatus = async () => {
    if (!toggleTarget || !userProfile) return;
    const nextStatus = toggleTarget.status === 'active' ? 'inactive' : 'active';
    try {
      await saveProduct(
        {
          ...toggleTarget,
          status: nextStatus,
        },
        { uid: userProfile.uid, displayName: userProfile.displayName },
        toggleTarget
      );
      showToast(
        'success',
        nextStatus === 'inactive' ? 'ปิดใช้งานสินค้าเรียบร้อย' : 'เปิดใช้งานสินค้าเรียบร้อย'
      );
    } catch (err) {
      showToast('error', 'เปลี่ยนสถานะไม่สำเร็จ', formatThaiFirebaseError(err));
    } finally {
      setToggleTarget(null);
    }
  };

  const handleAdjustSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustTarget || !userProfile) return;
    setAdjusting(true);
    try {
      const whName = warehouseMap.get(adjustTarget.warehouseId) || adjustTarget.warehouseId;
      const locName = locationMap.get(adjustTarget.locationId) || adjustTarget.locationId;
      await executeStockAdjustment(
        {
          idempotencyKey: `ADJ_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          productId: adjustTarget.product.productId,
          warehouseId: adjustTarget.warehouseId,
          warehouseName: whName,
          locationId: adjustTarget.locationId,
          locationName: locName,
          newQuantity: Number(adjustNewQty),
          reason: adjustReason.trim(),
        },
        { uid: userProfile.uid, displayName: userProfile.displayName }
      );
      showToast('success', 'ปรับปรุงยอดสต็อกและบันทึก Audit Log เรียบร้อย');
      setAdjustTarget(null);
      setAdjustReason('');
    } catch (err) {
      showToast('error', 'ปรับปรุงยอดไม่สำเร็จ', formatThaiFirebaseError(err));
    } finally {
      setAdjusting(false);
    }
  };

  const detailInventoryRows = useMemo(() => {
    if (!detailProduct) return [];
    return inventory.filter((i) => i.productId === detailProduct.productId);
  }, [detailProduct, inventory]);

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[260px]">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="ค้นหารหัสสินค้า, ชื่อ, บาร์โค้ด..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
            />
          </div>

          <button
            type="button"
            onClick={() => setScannerOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-slate-700 bg-slate-50 border border-slate-300 rounded-lg hover:bg-slate-100 whitespace-nowrap shrink-0"
          >
            <Camera className="w-4 h-4 text-blue-900" />
            สแกนค้นหา
          </button>

          <select
            value={typeFilter}
            onChange={(e) => {
              setTypeFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
          >
            <option value="ALL">ทุกประเภทสินค้า</option>
            {Object.entries(PRODUCT_TYPE_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>

          <select
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
          >
            <option value="ALL">ทุกหมวดหมู่</option>
            {categories.map((c) => (
              <option key={c.categoryId} value={c.categoryId}>
                {c.categoryName}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
          >
            <option value="ALL">ทุกสถานะ</option>
            <option value="active">ใช้งานอยู่</option>
            <option value="inactive">ปิดใช้งาน</option>
          </select>
        </div>

        {canManage && (
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 px-4 py-2 bg-blue-900 text-white text-sm font-medium rounded-lg hover:bg-blue-950 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            เพิ่มสินค้าใหม่
          </button>
        )}
      </div>

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-slate-600 text-xs border-b border-slate-200">
              <tr>
                <th className="py-3 px-4 font-semibold">รหัสสินค้า</th>
                <th className="py-3 px-4 font-semibold">ชื่อสินค้า</th>
                <th className="py-3 px-4 font-semibold">หมวดหมู่ / ประเภท</th>
                <th className="py-3 px-4 font-semibold text-right">คงเหลือรวม</th>
                <th className="py-3 px-4 font-semibold text-right">ขั้นต่ำ</th>
                <th className="py-3 px-4 font-semibold text-right">ราคาทุน</th>
                <th className="py-3 px-4 font-semibold">สถานะ</th>
                <th className="py-3 px-4 font-semibold text-right">จัดการ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pagedProducts.map((prod) => {
                const totalQty = stockTotalsByProduct.get(prod.productId) || 0;
                return (
                  <tr key={prod.productId} className="hover:bg-slate-50/80">
                    <td className="py-3 px-4 font-mono text-xs text-slate-700 font-medium">
                      {prod.productCode}
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-3">
                        {prod.imageUrl ? (
                          <img
                            src={prod.imageUrl}
                            alt={prod.productName}
                            referrerPolicy="no-referrer"
                            className="w-9 h-9 rounded-lg object-cover border border-slate-200 shrink-0"
                          />
                        ) : (
                          <div className="w-9 h-9 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0 text-slate-400">
                            <Package className="w-4 h-4" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 truncate max-w-[220px]">
                            {prod.productName}
                          </p>
                          <p className="text-xs text-slate-500 font-mono truncate">
                            BC: {prod.barcode || '-'}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <p className="font-medium text-slate-800">
                        {categoryMap.get(prod.categoryId) || '-'}
                      </p>
                      <p className="text-slate-500">{PRODUCT_TYPE_LABELS[prod.productType]}</p>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {formatNumber(totalQty)} {prod.unit}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-500">
                      {formatNumber(prod.minimumStock)} {prod.unit}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-800">
                      {formatCurrency(prod.costPrice, settings.currency)}
                    </td>
                    <td className="py-3 px-4 text-xs font-medium">
                      {prod.status === 'active' ? (
                        <span className="text-emerald-700">ใช้งานอยู่</span>
                      ) : (
                        <span className="text-red-600">ปิดใช้งาน</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setDetailProduct(prod)}
                          title="ดูรายละเอียด & ยอดแยกคลัง & ฉลาก"
                          className="p-1.5 text-slate-600 hover:text-blue-900 hover:bg-blue-50 rounded-md"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        {canManage && (
                          <>
                            <button
                              type="button"
                              onClick={() => openEditModal(prod)}
                              title="แก้ไขสินค้า"
                              className="p-1.5 text-slate-600 hover:text-blue-900 hover:bg-blue-50 rounded-md"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setToggleTarget(prod)}
                              title={prod.status === 'active' ? 'ปิดใช้งาน' : 'เปิดใช้งาน'}
                              className={`p-1.5 rounded-md ${
                                prod.status === 'active'
                                  ? 'text-slate-600 hover:text-red-600 hover:bg-red-50'
                                  : 'text-emerald-700 hover:bg-emerald-50'
                              }`}
                            >
                              <Power className="w-4 h-4" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}

              {pagedProducts.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-sm text-slate-400">
                    {products.length === 0
                      ? 'ยังไม่มีข้อมูลสินค้าในระบบ คลิก "เพิ่มสินค้าใหม่" เพื่อเริ่มต้น'
                      : 'ไม่พบสินค้าที่ตรงกับเงื่อนไขการค้นหา'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <Pagination
          currentPage={page}
          totalItems={filteredProducts.length}
          pageSize={PAGE_SIZE}
          onPageChange={setPage}
        />
      </div>

      {/* Add/Edit Product Modal */}
      {formOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50">
          <div className="bg-white border border-slate-200 rounded-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-200">
              <h3 className="text-base font-bold text-slate-900">
                {editingProduct ? 'แก้ไขข้อมูลสินค้า' : 'เพิ่มสินค้าใหม่'}
              </h3>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitForm} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    รหัสสินค้า (ไม่ซ้ำ) *
                  </label>
                  <input
                    type="text"
                    value={productCode}
                    onChange={(e) => setProductCode(e.target.value)}
                    required
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    ชื่อสินค้า *
                  </label>
                  <input
                    type="text"
                    value={productName}
                    onChange={(e) => setProductName(e.target.value)}
                    required
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    บาร์โค้ด (Barcode)
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={barcode}
                      onChange={(e) => setBarcode(e.target.value)}
                      className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => setBarcode(`885${Date.now().toString().slice(-10)}`)}
                      className="px-2.5 py-2 text-xs bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg whitespace-nowrap"
                    >
                      สุ่มเลข
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    QR Code
                  </label>
                  <input
                    type="text"
                    value={qrCode}
                    onChange={(e) => setQrCode(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    หมวดหมู่สินค้า *
                  </label>
                  <select
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                    required
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">-- เลือกหมวดหมู่ --</option>
                    {categories
                      .filter((c) => c.status === 'active')
                      .map((c) => (
                        <option key={c.categoryId} value={c.categoryId}>
                          {c.categoryName}
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    ประเภทสินค้า *
                  </label>
                  <select
                    value={productType}
                    onChange={(e) => setProductType(e.target.value as ProductType)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {Object.entries(PRODUCT_TYPE_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    หน่วยนับ *
                  </label>
                  <select
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {settings.units.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    จำนวนขั้นต่ำ (Alert) *
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={minimumStock}
                    onChange={(e) => setMinimumStock(e.target.value)}
                    required
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    ราคาทุน ({settings.currency}) *
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={costPrice}
                    onChange={(e) => setCostPrice(e.target.value)}
                    required
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    ราคาขาย ({settings.currency})
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={sellingPrice}
                    onChange={(e) => setSellingPrice(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  รูปภาพสินค้า (อัปโหลดไปยัง Firebase Storage)
                </label>
                <div className="flex flex-wrap items-center gap-3">
                  <label className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg text-xs font-medium text-slate-700 cursor-pointer">
                    <Upload className="w-4 h-4" />
                    {uploadingImg ? 'กำลังอัปโหลด...' : 'อัปโหลดรูปภาพ'}
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleImageUpload}
                      disabled={uploadingImg}
                      className="hidden"
                    />
                  </label>
                  <input
                    type="url"
                    value={imageUrl}
                    onChange={(e) => setImageUrl(e.target.value)}
                    placeholder="หรือระบุ URL รูปภาพ"
                    className="flex-1 min-w-[200px] px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  รายละเอียดสินค้า
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={saving || uploadingImg}
                  className="px-4 py-2 text-sm font-medium text-white bg-blue-900 rounded-lg hover:bg-blue-950 disabled:opacity-50"
                >
                  {saving ? 'กำลังบันทึก...' : 'บันทึกสินค้า'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Product Detail & Multi-Warehouse Breakdown Modal */}
      {detailProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50">
          <div className="bg-white border border-slate-200 rounded-xl max-w-3xl w-full max-h-[90vh] overflow-y-auto p-6 shadow-xl space-y-5">
            <div className="flex items-start justify-between pb-3 border-b border-slate-200">
              <div>
                <p className="text-xs font-mono text-slate-500">{detailProduct.productCode}</p>
                <h3 className="text-lg font-bold text-slate-900">{detailProduct.productName}</h3>
              </div>
              <button
                type="button"
                onClick={() => setDetailProduct(null)}
                className="text-slate-400 hover:text-slate-600 p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-2 text-sm">
                <p>
                  <span className="text-slate-500">หมวดหมู่:</span>{' '}
                  <span className="font-medium">
                    {categoryMap.get(detailProduct.categoryId) || '-'}
                  </span>
                </p>
                <p>
                  <span className="text-slate-500">ประเภท:</span>{' '}
                  <span className="font-medium">
                    {PRODUCT_TYPE_LABELS[detailProduct.productType]}
                  </span>
                </p>
                <p>
                  <span className="text-slate-500">ราคาทุน:</span>{' '}
                  <span className="font-mono font-medium">
                    {formatCurrency(detailProduct.costPrice, settings.currency)}
                  </span>
                </p>
                <p>
                  <span className="text-slate-500">จำนวนขั้นต่ำ:</span>{' '}
                  <span className="font-mono font-medium">
                    {formatNumber(detailProduct.minimumStock)} {detailProduct.unit}
                  </span>
                </p>
                {detailProduct.description && (
                  <p className="text-xs text-slate-600 pt-1">{detailProduct.description}</p>
                )}
              </div>

              <div>
                <p className="text-xs font-semibold text-slate-700 mb-2 flex items-center gap-1.5">
                  <QrCode className="w-4 h-4 text-blue-900" />
                  บาร์โค้ด &amp; QR Code สำหรับพิมพ์ฉลาก
                </p>
                <BarcodeLabel product={detailProduct} factoryName={settings.factoryName} />
              </div>
            </div>

            <div>
              <h4 className="text-sm font-bold text-slate-900 mb-2">
                ยอดคงเหลือแยกตามคลังสินค้าและตำแหน่งจัดเก็บ
              </h4>
              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-3 font-semibold">คลังสินค้า</th>
                      <th className="py-2.5 px-3 font-semibold">ตำแหน่งจัดเก็บ</th>
                      <th className="py-2.5 px-3 font-semibold text-right">คงเหลือจริง</th>
                      <th className="py-2.5 px-3 font-semibold text-right">พร้อมเบิก</th>
                      {canAdjust && <th className="py-2.5 px-3 font-semibold text-right">ปรับยอด</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {detailInventoryRows.map((inv) => (
                      <tr key={inv.inventoryId}>
                        <td className="py-2.5 px-3 font-medium text-slate-900">
                          {warehouseMap.get(inv.warehouseId) || inv.warehouseId}
                        </td>
                        <td className="py-2.5 px-3 text-slate-600">
                          {locationMap.get(inv.locationId) || inv.locationId}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold">
                          {formatNumber(inv.quantity)} {detailProduct.unit}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-700 font-semibold">
                          {formatNumber(inv.availableQuantity)} {detailProduct.unit}
                        </td>
                        {canAdjust && (
                          <td className="py-2.5 px-3 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                setAdjustTarget({
                                  product: detailProduct,
                                  warehouseId: inv.warehouseId,
                                  locationId: inv.locationId,
                                  currentQty: inv.quantity,
                                });
                                setAdjustNewQty(String(inv.quantity));
                              }}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-blue-900 bg-blue-50 hover:bg-blue-100 rounded"
                            >
                              <SlidersHorizontal className="w-3 h-3" />
                              ปรับยอด
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                    {detailInventoryRows.length === 0 && (
                      <tr>
                        <td colSpan={canAdjust ? 5 : 4} className="py-6 text-center text-slate-400">
                          ยังไม่มีสต็อกสินค้านี้ในคลังใดๆ (บันทึกรับสินค้าเข้าเพื่อเริ่มจัดเก็บ)
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Stock Adjustment Modal */}
      {adjustTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 shadow-xl">
            <h3 className="text-base font-bold text-slate-900 mb-1">ปรับปรุงยอดสต็อกสินค้า</h3>
            <p className="text-xs text-slate-500 mb-4">
              {adjustTarget.product.productName} · คลัง{' '}
              {warehouseMap.get(adjustTarget.warehouseId)}
            </p>
            <form onSubmit={handleAdjustSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  ยอดคงเหลือปัจจุบันตามระบบ
                </label>
                <p className="text-sm font-mono font-bold text-slate-900">
                  {formatNumber(adjustTarget.currentQty)} {adjustTarget.product.unit}
                </p>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  ยอดคงเหลือใหม่ที่ต้องการตั้งค่า *
                </label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={adjustNewQty}
                  onChange={(e) => setAdjustNewQty(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  เหตุผลในการปรับยอด (บังคับบันทึก Audit Log) *
                </label>
                <textarea
                  rows={2}
                  value={adjustReason}
                  onChange={(e) => setAdjustReason(e.target.value)}
                  required
                  placeholder="เช่น สินค้าชำรุดจากกระบวนการผลิต / แก้ไขข้อมูลตั้งต้น"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAdjustTarget(null)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={adjusting}
                  className="px-4 py-2 text-sm font-medium text-white bg-blue-900 rounded-lg hover:bg-blue-950 disabled:opacity-50"
                >
                  {adjusting ? 'กำลังบันทึก...' : 'ยืนยันปรับยอด'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Deactivate/Reactivate Confirm */}
      <ConfirmDialog
        open={Boolean(toggleTarget)}
        title={
          toggleTarget?.status === 'active' ? 'ยืนยันการปิดใช้งานสินค้า' : 'ยืนยันการเปิดใช้งานสินค้า'
        }
        description={`ต้องการ${toggleTarget?.status === 'active' ? 'ปิดใช้งาน' : 'เปิดใช้งาน'}สินค้า "${toggleTarget?.productName}" ใช่หรือไม่? (ระบบไม่ลบประวัติธุรกรรมย้อนหลัง)`}
        variant={toggleTarget?.status === 'active' ? 'danger' : 'primary'}
        onConfirm={() => void handleConfirmToggleStatus()}
        onCancel={() => setToggleTarget(null)}
      />

      {/* Camera Scanner Modal */}
      <BarcodeScannerModal
        open={scannerOpen}
        title="สแกนบาร์โค้ด / QR Code เพื่อค้นหาสินค้า"
        onDetected={(code) => {
          setSearch(code);
          setPage(1);
          const found = products.find(
            (p) =>
              p.productCode.toLowerCase() === code.toLowerCase() ||
              p.barcode.toLowerCase() === code.toLowerCase() ||
              p.qrCode.toLowerCase() === code.toLowerCase()
          );
          if (found) {
            setDetailProduct(found);
          } else {
            showToast('info', 'ค้นหาด้วยรหัสสแกนแล้ว', `รหัสที่สแกน: ${code}`);
          }
        }}
        onClose={() => setScannerOpen(false)}
      />
    </div>
  );
}
