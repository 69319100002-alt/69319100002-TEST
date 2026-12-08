import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import { db } from '../firebase/config';
import { handleFirestoreError, OperationType } from '../firebase/errorHandler';
import {
  Category,
  DEFAULT_SETTINGS,
  InventoryRecord,
  Product,
  StockCount,
  StockTransaction,
  StockTransfer,
  Supplier,
  SystemSettings,
  Warehouse,
  WarehouseLocation,
  WmsNotification,
} from '../types/wms';
import { useAuth } from './AuthContext';

interface WmsDataContextValue {
  loading: boolean;
  products: Product[];
  categories: Category[];
  warehouses: Warehouse[];
  locations: WarehouseLocation[];
  inventory: InventoryRecord[];
  suppliers: Supplier[];
  transactions: StockTransaction[];
  transfers: StockTransfer[];
  stockCounts: StockCount[];
  notifications: WmsNotification[];
  settings: SystemSettings;
  unreadNotificationsCount: number;
  accessibleWarehouses: Warehouse[];
}

const WmsDataContext = createContext<WmsDataContextValue | undefined>(undefined);

export function WmsDataProvider({ children }: { children: React.ReactNode }) {
  const { authReady, userProfile, isAdmin, isActiveUser } = useAuth();

  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [locations, setLocations] = useState<WarehouseLocation[]>([]);
  const [inventory, setInventory] = useState<InventoryRecord[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [transactions, setTransactions] = useState<StockTransaction[]>([]);
  const [transfers, setTransfers] = useState<StockTransfer[]>([]);
  const [stockCounts, setStockCounts] = useState<StockCount[]>([]);
  const [notifications, setNotifications] = useState<WmsNotification[]>([]);
  const [settings, setSettings] = useState<SystemSettings>({
    ...DEFAULT_SETTINGS,
    updatedBy: 'system',
  });
  const [loading, setLoading] = useState(true);

  const uid = userProfile?.uid || '';
  const canAllWh = Boolean(isAdmin || userProfile?.canAccessAllWarehouses);
  const allowedWhKey = (userProfile?.allowedWarehouseIds || []).slice(0, 10).join(',');

  useEffect(() => {
    if (!authReady || !uid || !isActiveUser) {
      setProducts([]);
      setCategories([]);
      setWarehouses([]);
      setLocations([]);
      setInventory([]);
      setSuppliers([]);
      setTransactions([]);
      setTransfers([]);
      setStockCounts([]);
      setNotifications([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    const allowedWhIds = allowedWhKey ? allowedWhKey.split(',') : [];
    const unsubs: Array<() => void> = [];

    // 1. Products (bounded)
    unsubs.push(
      onSnapshot(
        query(collection(db, 'products'), where('status', 'in', ['active', 'inactive']), limit(300)),
        (snap) => {
          setProducts(snap.docs.map((d) => d.data() as Product));
          setLoading(false);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'products')
      )
    );

    // 2. Categories
    unsubs.push(
      onSnapshot(
        query(collection(db, 'categories'), where('status', 'in', ['active', 'inactive']), limit(150)),
        (snap) => setCategories(snap.docs.map((d) => d.data() as Category)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'categories')
      )
    );

    // 3. Warehouses
    unsubs.push(
      onSnapshot(
        query(collection(db, 'warehouses'), where('status', 'in', ['active', 'inactive']), limit(100)),
        (snap) => setWarehouses(snap.docs.map((d) => d.data() as Warehouse)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'warehouses')
      )
    );

    // 4. Suppliers
    unsubs.push(
      onSnapshot(
        query(collection(db, 'suppliers'), where('status', 'in', ['active', 'inactive']), limit(200)),
        (snap) => setSuppliers(snap.docs.map((d) => d.data() as Supplier)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'suppliers')
      )
    );

    // 5. System Settings
    unsubs.push(
      onSnapshot(
        doc(db, 'settings', 'general'),
        (snap) => {
          if (snap.exists()) {
            setSettings(snap.data() as SystemSettings);
          }
        },
        (err) => handleFirestoreError(err, OperationType.GET, 'settings/general')
      )
    );

    // Warehouse-scoped collections
    if (canAllWh || allowedWhIds.length > 0) {
      // 6. Locations
      const locQ = canAllWh
        ? query(collection(db, 'warehouse_locations'), limit(300))
        : query(
            collection(db, 'warehouse_locations'),
            where('warehouseId', 'in', allowedWhIds),
            limit(300)
          );
      unsubs.push(
        onSnapshot(
          locQ,
          (snap) => setLocations(snap.docs.map((d) => d.data() as WarehouseLocation)),
          (err) => handleFirestoreError(err, OperationType.LIST, 'warehouse_locations')
        )
      );

      // 7. Inventory
      const invQ = canAllWh
        ? query(collection(db, 'inventory'), limit(500))
        : query(collection(db, 'inventory'), where('warehouseId', 'in', allowedWhIds), limit(500));
      unsubs.push(
        onSnapshot(
          invQ,
          (snap) =>
            setInventory(
              snap.docs.map((d) => ({ ...(d.data() as Omit<InventoryRecord, 'inventoryId'>), inventoryId: d.id }))
            ),
          (err) => handleFirestoreError(err, OperationType.LIST, 'inventory')
        )
      );

      // 8. Recent Stock Transactions (for Dashboard charts + live movement)
      const txQ = canAllWh
        ? query(collection(db, 'stock_transactions'), orderBy('createdAt', 'desc'), limit(200))
        : query(
            collection(db, 'stock_transactions'),
            where('warehouseId', 'in', allowedWhIds),
            orderBy('createdAt', 'desc'),
            limit(200)
          );
      unsubs.push(
        onSnapshot(
          txQ,
          (snap) => setTransactions(snap.docs.map((d) => d.data() as StockTransaction)),
          (err) => handleFirestoreError(err, OperationType.LIST, 'stock_transactions')
        )
      );

      // 9. Stock Transfers
      if (canAllWh) {
        unsubs.push(
          onSnapshot(
            query(collection(db, 'stock_transfers'), orderBy('createdAt', 'desc'), limit(100)),
            (snap) => setTransfers(snap.docs.map((d) => d.data() as StockTransfer)),
            (err) => handleFirestoreError(err, OperationType.LIST, 'stock_transfers')
          )
        );
      } else {
        let srcList: StockTransfer[] = [];
        let dstList: StockTransfer[] = [];
        const mergeTransfers = () => {
          const map = new Map<string, StockTransfer>();
          [...srcList, ...dstList].forEach((t) => map.set(t.transferId, t));
          setTransfers(
            Array.from(map.values()).sort(
              (a, b) => (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0)
            )
          );
        };
        unsubs.push(
          onSnapshot(
            query(
              collection(db, 'stock_transfers'),
              where('sourceWarehouseId', 'in', allowedWhIds),
              limit(80)
            ),
            (snap) => {
              srcList = snap.docs.map((d) => d.data() as StockTransfer);
              mergeTransfers();
            },
            (err) => handleFirestoreError(err, OperationType.LIST, 'stock_transfers')
          )
        );
        unsubs.push(
          onSnapshot(
            query(
              collection(db, 'stock_transfers'),
              where('destinationWarehouseId', 'in', allowedWhIds),
              limit(80)
            ),
            (snap) => {
              dstList = snap.docs.map((d) => d.data() as StockTransfer);
              mergeTransfers();
            },
            (err) => handleFirestoreError(err, OperationType.LIST, 'stock_transfers')
          )
        );
      }

      // 10. Stock Counts
      const cntQ = canAllWh
        ? query(collection(db, 'stock_counts'), orderBy('createdAt', 'desc'), limit(100))
        : query(
            collection(db, 'stock_counts'),
            where('warehouseId', 'in', allowedWhIds),
            orderBy('createdAt', 'desc'),
            limit(100)
          );
      unsubs.push(
        onSnapshot(
          cntQ,
          (snap) => setStockCounts(snap.docs.map((d) => d.data() as StockCount)),
          (err) => handleFirestoreError(err, OperationType.LIST, 'stock_counts')
        )
      );

      // 11. Notifications
      const notifQ = canAllWh
        ? query(collection(db, 'notifications'), orderBy('createdAt', 'desc'), limit(80))
        : query(
            collection(db, 'notifications'),
            where('warehouseId', 'in', ['', ...allowedWhIds.slice(0, 9)]),
            orderBy('createdAt', 'desc'),
            limit(80)
          );
      unsubs.push(
        onSnapshot(
          notifQ,
          (snap) => setNotifications(snap.docs.map((d) => d.data() as WmsNotification)),
          (err) => handleFirestoreError(err, OperationType.LIST, 'notifications')
        )
      );
    } else {
      setLocations([]);
      setInventory([]);
      setTransactions([]);
      setTransfers([]);
      setStockCounts([]);
      setNotifications([]);
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [authReady, uid, isActiveUser, canAllWh, allowedWhKey]);

  const accessibleWarehouses = useMemo(() => {
    if (canAllWh) return warehouses;
    const allowedSet = new Set(userProfile?.allowedWarehouseIds || []);
    return warehouses.filter((w) => allowedSet.has(w.warehouseId));
  }, [warehouses, canAllWh, userProfile?.allowedWarehouseIds]);

  const unreadNotificationsCount = useMemo(() => {
    if (!uid) return 0;
    return notifications.filter((n) => !n.readBy.includes(uid)).length;
  }, [notifications, uid]);

  return (
    <WmsDataContext.Provider
      value={{
        loading,
        products,
        categories,
        warehouses,
        locations,
        inventory,
        suppliers,
        transactions,
        transfers,
        stockCounts,
        notifications,
        settings,
        unreadNotificationsCount,
        accessibleWarehouses,
      }}
    >
      {children}
    </WmsDataContext.Provider>
  );
}

export function useWmsData(): WmsDataContextValue {
  const ctx = useContext(WmsDataContext);
  if (!ctx) throw new Error('useWmsData must be used within WmsDataProvider');
  return ctx;
}
