import ExportButton from '@/components/ExportButton';
import { useSearchParams } from 'react-router-dom';
import { useState, useEffect, useCallback, useMemo, useRef, type FC, type Key } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Form, message } from 'antd';
import type { TableProps } from 'antd/es/table';
import type { SorterResult } from 'antd/es/table/interface';
import dayjs, { type Dayjs } from 'dayjs';
import { ArrowDownOutlined, EditOutlined, PlusOutlined } from '@ant-design/icons';
import { useSimpleApi, useSimpleApiData } from '@/hooks/useSimpleApi';
import { usePermissions } from '@/auth/usePermissions';
import { lookupProductPrice } from '@/api/productPrices';
import PageListBar from '@/components/page/PageListBar';
import PageHeader from '@/components/page/PageHeader';
import InboundFilter from '@/pages/Inbound/components/InboundFilter';
import InboundTable from '@/pages/Inbound/components/InboundTable';
import InboundModal from '@/pages/Inbound/components/InboundModal.tsx';
import InboundBatchModal from '@/pages/Inbound/components/InboundBatchModal.tsx';
import PendingDraftLink from '@/pages/TransactionDrafts/PendingDraftLink';
import type {
  ApiListResponse,
  FetchParams,
  InboundFilters,
  InboundFormValues,
  InboundListResponse,
  InboundRecord,
  Partner,
  Product,
  SorterState
} from './types';

interface PaginationState {
  readonly current: number;
  readonly pageSize: number;
  readonly total: number;
}
const DEFAULT_PAGINATION: PaginationState = {
  current: 1,
  pageSize: 10,
  total: 0
};

const Inbound: FC = () => {
  const { t } = useTranslation();
  const { canWrite, hasPermission } = usePermissions();
  const [exportFilters, setExportFilters] = useState<Record<string, unknown>>({});
  const [entryParams] = useSearchParams();
  const [inboundRecords, setInboundRecords] = useState<InboundRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [modalVisible, setModalVisible] = useState(
    () => canWrite && entryParams.get('create') === '1'
  );
  const [batchModalVisible, setBatchModalVisible] = useState(false);
  const [editingRecord, setEditingRecord] = useState<InboundRecord | null>(null);
  const [form] = Form.useForm<InboundFormValues>();
  const [batchForm] = Form.useForm<InboundFormValues>();
  const [selectedRowKeys, setSelectedRowKeys] = useState<Key[]>([]);
  const [filters, setFilters] = useState<InboundFilters>({
    keyword: undefined,
    supplier_short_name: undefined,
    product_model: undefined,
    order_number: undefined,
    invoice_number: undefined,
    receipt_number: undefined,
    dateRange: [null, null]
  });
  const [sorter, setSorter] = useState<SorterState>({});
  const [manualPrice, setManualPrice] = useState(false);
  const [batchManualPrice, setBatchManualPrice] = useState(false);
  const [priceNotFound, setPriceNotFound] = useState(false);
  const [batchPriceNotFound, setBatchPriceNotFound] = useState(false);
  const priceLookupRequestId = useRef(0);
  const batchPriceLookupRequestId = useRef(0);
  const [pagination, setPagination] = useState<PaginationState>(DEFAULT_PAGINATION);

  const { get, post, put, delete: deleteRequest } = useSimpleApi();

  const { data: partnersResponse } = useSimpleApiData<ApiListResponse<Partner>>('/partners', {
    data: []
  });
  const { data: productsResponse } = useSimpleApiData<ApiListResponse<Product>>('/products', {
    data: []
  });

  const partners = useMemo<Partner[]>(() => {
    const data = partnersResponse?.data;
    if (!Array.isArray(data)) {
      return [];
    }
    return data.filter((partner) => partner.type === 0);
  }, [partnersResponse]);

  const products = useMemo<Product[]>(() => {
    const data = productsResponse?.data;
    return Array.isArray(data) ? data : [];
  }, [productsResponse]);

  const keyword = filters.keyword ?? '';
  const supplierShortName = filters.supplier_short_name ?? '';
  const productModel = filters.product_model ?? '';
  const orderNumber = filters.order_number ?? '';
  const invoiceNumber = filters.invoice_number ?? '';
  const receiptNumber = filters.receipt_number ?? '';
  const [startDateRaw, endDateRaw] = filters.dateRange;
  const startDate = startDateRaw ?? '';
  const endDate = endDateRaw ?? '';

  useEffect(() => {
    setSelectedRowKeys([]);
  }, [
    keyword,
    supplierShortName,
    productModel,
    orderNumber,
    invoiceNumber,
    receiptNumber,
    startDate,
    endDate
  ]);

  const fetchInboundRecords = useCallback(
    async (params: FetchParams = {}) => {
      try {
        setLoading(true);
        const page = params.page ?? 1;
        const query = new URLSearchParams({
          page: String(page),
          keyword: params.keyword ?? keyword,
          supplier_short_name: params.supplier_short_name ?? supplierShortName,
          product_model: params.product_model ?? productModel,
          order_number: params.order_number ?? orderNumber,
          invoice_number: params.invoice_number ?? invoiceNumber,
          receipt_number: params.receipt_number ?? receiptNumber,
          start_date: params.start_date ?? startDate,
          end_date: params.end_date ?? endDate,
          sort_field: params.sort_field ?? sorter.field ?? '',
          sort_order: params.sort_order ?? sorter.order ?? ''
        });

        const result = await get<InboundListResponse>(`/inbound?${query.toString()}`);

        setInboundRecords(Array.isArray(result?.data) ? result.data : []);
        setExportFilters({
          partnerShortName: query.get('supplier_short_name') || undefined,
          productModel: query.get('product_model') || undefined,
          keyword: query.get('keyword') || undefined,
          orderNumber: query.get('order_number') || undefined,
          invoiceNumber: query.get('invoice_number') || undefined,
          receiptNumber: query.get('receipt_number') || undefined,
          startDate: query.get('start_date') || undefined,
          endDate: query.get('end_date') || undefined,
          sortField: query.get('sort_field') || undefined,
          sortOrder: query.get('sort_order') || undefined
        });
        setPagination((prev: PaginationState) => ({
          current: result?.pagination?.page ?? page,
          pageSize: result?.pagination?.limit ?? prev.pageSize,
          total: result?.pagination?.total ?? prev.total
        }));
      } catch (error) {
        console.error('获取入库记录失败:', error);
        setInboundRecords([]);
      } finally {
        setLoading(false);
      }
    },
    [
      endDate,
      get,
      invoiceNumber,
      keyword,
      orderNumber,
      productModel,
      sorter.field,
      sorter.order,
      startDate,
      supplierShortName,
      receiptNumber
    ]
  );

  useEffect(() => {
    fetchInboundRecords({ page: 1 });
  }, [fetchInboundRecords]);

  const handleAdd = (): void => {
    if (!canWrite) return;
    setEditingRecord(null);
    setManualPrice(false);
    priceLookupRequestId.current += 1;
    setPriceNotFound(false);
    form.resetFields();
    form.setFieldsValue({
      inbound_date: dayjs(),
      manual_price: false
    });
    setModalVisible(true);
  };

  useEffect(() => {
    if (canWrite && entryParams.get('create') === '1') {
      handleAdd();
    }
    // This entry action runs once when the destination is mounted.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleEdit = (record: InboundRecord): void => {
    if (!canWrite) return;
    setEditingRecord(record);
    const supplier = partners.find((partner) => partner.code === record.supplier_code);
    const product = products.find((item) => item.product_model === record.product_model);

    form.setFieldsValue({
      ...record,
      supplier_short_name: record.partner?.short_name || supplier?.short_name,
      supplier_code: record.supplier_code,
      product_code: product?.code ?? '',
      inbound_date: record.inbound_date ? dayjs(record.inbound_date) : null,
      invoice_date: record.invoice_date ? dayjs(record.invoice_date) : null,
      receipt_number: record.receipt_number ?? null
    });

    setManualPrice(Boolean(form.getFieldValue('manual_price')));
    priceLookupRequestId.current += 1;
    setPriceNotFound(false);
    setModalVisible(true);
  };

  const handleDelete = async (id: number): Promise<void> => {
    if (!canWrite) return;
    try {
      await deleteRequest(`/inbound/${id}`);
      message.success(t('common.deleteSuccess') ?? '删除成功');
      fetchInboundRecords();
    } catch (error) {
      console.error('删除失败:', error);
      message.error(t('common.deleteFailed') ?? '删除失败');
    }
  };

  const handleSave = async (values: InboundFormValues): Promise<void> => {
    if (!canWrite) return;
    try {
      const supplierCode = values.supplier_code;
      const supplierShortNameValue = values.supplier_short_name;
      const productCode = values.product_code;
      const productModelValue = values.product_model;

      if (supplierCode && supplierShortNameValue) {
        const supplier = partners.find((partner) => partner.code === supplierCode);
        if (supplier?.short_name !== supplierShortNameValue) {
          message.error(t('inbound.supplierMismatch') ?? '供应商代号与简称不匹配，请重新选择');
          return;
        }
      }

      if (productCode && productModelValue) {
        const product = products.find((item) => item.code === productCode);
        if (product?.product_model !== productModelValue) {
          message.error(t('inbound.productMismatch') ?? '产品代号与型号不匹配，请重新选择');
          return;
        }
      }

      const quantity = Number(values.quantity ?? 0);
      const unitPrice = Number(values.unit_price ?? 0);

      const payload = {
        ...values,
        inbound_date: values.inbound_date ? values.inbound_date.format('YYYY-MM-DD') : null,
        invoice_date: values.invoice_date ? values.invoice_date.format('YYYY-MM-DD') : null,
        total_price: quantity * unitPrice
      };

      if (editingRecord) {
        await put(`/inbound/${editingRecord.id}`, payload);
        message.success(t('inbound.editSuccess') ?? '修改成功');
      } else {
        await post('/inbound', payload);
        message.success(t('inbound.addSuccess') ?? '新增成功');
      }

      setModalVisible(false);
      fetchInboundRecords();
    } catch (error) {
      console.error('保存失败:', error);
      const errorMessage =
        error instanceof Error ? error.message : (t('inbound.saveFailed') ?? '保存失败');
      message.error(errorMessage);
    }
  };

  const handleSupplierCodeChange = (value: string): void => {
    const supplier = partners.find((partner) => partner.code === value);
    if (supplier) {
      form.setFieldsValue({
        supplier_short_name: supplier.short_name,
        supplier_full_name: supplier.full_name ?? null
      });
    }
    handlePartnerOrProductChange();
  };

  const handleSupplierShortNameChange = (value: string): void => {
    const supplier = partners.find((partner) => partner.short_name === value);
    if (supplier) {
      form.setFieldsValue({
        supplier_code: supplier.code ?? null,
        supplier_full_name: supplier.full_name ?? null
      });
    }
    handlePartnerOrProductChange();
  };

  const handleProductCodeChange = (value: string): void => {
    const product = products.find((item) => item.code === value);
    if (product) {
      form.setFieldsValue({
        product_model: product.product_model,
        product_category: product.category ?? null
      });
    }
    handlePartnerOrProductChange();
  };

  const handleProductModelChange = (value: string): void => {
    const product = products.find((item) => item.product_model === value);
    if (product) {
      form.setFieldsValue({
        product_code: product.code ?? null,
        product_category: product.category ?? null
      });
    }
    handlePartnerOrProductChange();
  };

  const handlePartnerOrProductChange = async (): Promise<void> => {
    if (manualPrice) {
      return;
    }

    const supplierShortNameValue = form.getFieldValue('supplier_short_name') as string | undefined;
    const productModelValue = form.getFieldValue('product_model') as string | undefined;
    const inboundDateValue = form.getFieldValue('inbound_date') as Dayjs | undefined;

    if (!supplierShortNameValue || !productModelValue || !inboundDateValue) {
      setPriceNotFound(false);
      return;
    }

    const supplier = partners.find((item) => item.short_name === supplierShortNameValue);
    const product = products.find((item) => item.product_model === productModelValue);
    if (!supplier || !product) {
      setPriceNotFound(false);
      return;
    }

    const requestId = ++priceLookupRequestId.current;
    setPriceNotFound(false);

    try {
      const unitPrice = await lookupProductPrice({
        partnerShortName: supplierShortNameValue,
        productModel: productModelValue,
        date: inboundDateValue.format('YYYY-MM-DD')
      });

      if (requestId !== priceLookupRequestId.current) {
        return;
      }

      if (unitPrice === null) {
        form.setFieldsValue({ unit_price: undefined, total_price: undefined });
        setPriceNotFound(true);
        return;
      }

      form.setFieldsValue({ unit_price: unitPrice });
      handlePriceOrQuantityChange();
    } catch (error) {
      if (requestId !== priceLookupRequestId.current) {
        return;
      }

      console.error('Failed to look up product price:', error);
      form.setFieldsValue({ unit_price: undefined, total_price: undefined });
      setPriceNotFound(false);
      message.error(t('inbound.autoPriceFailed'));
    }
  };

  const handlePriceOrQuantityChange = (): void => {
    const quantityValue = Number(form.getFieldValue('quantity') ?? 0);
    const unitPriceValue = Number(form.getFieldValue('unit_price') ?? 0);
    form.setFieldsValue({ total_price: quantityValue * unitPriceValue });
  };

  const handleBatchEdit = (): void => {
    if (!canWrite) return;
    if (selectedRowKeys.length === 0) {
      message.warning('Please select at least one record to edit');
      return;
    }
    setBatchManualPrice(false);
    batchPriceLookupRequestId.current += 1;
    setBatchPriceNotFound(false);
    batchForm.resetFields();
    batchForm.setFieldsValue({
      manual_price: false
    });
    setBatchModalVisible(true);
  };

  const handleBatchSave = async (values: InboundFormValues): Promise<void> => {
    if (!canWrite) return;
    try {
      const updates: Record<string, string | number | null> = {};

      // Only include fields that are actually filled
      if (values.supplier_code) updates['supplier_code'] = values.supplier_code;
      if (values.supplier_short_name) updates['supplier_short_name'] = values.supplier_short_name;
      if (values.supplier_full_name) updates['supplier_full_name'] = values.supplier_full_name;
      if (values.product_code) updates['product_code'] = values.product_code;
      if (values.product_model) updates['product_model'] = values.product_model;
      if (values.quantity) updates['quantity'] = values.quantity;
      if (values.unit_price !== undefined && values.unit_price !== null)
        updates['unit_price'] = values.unit_price;
      if (values.inbound_date) updates['inbound_date'] = values.inbound_date.format('YYYY-MM-DD');
      if (values.invoice_date) updates['invoice_date'] = values.invoice_date.format('YYYY-MM-DD');
      if (values.invoice_number) updates['invoice_number'] = values.invoice_number;
      if (values.receipt_number) updates['receipt_number'] = values.receipt_number;
      if (values.order_number) updates['order_number'] = values.order_number;
      if (values.remark) updates['remark'] = values.remark;

      const payload = {
        ids: selectedRowKeys.map((key) => Number(key)),
        updates
      };

      const result = await post<{ updated: number; notFound: number[] }>('/inbound/batch', payload);

      message.success(`Batch update completed! ${result.updated} records updated.`);
      if (result.notFound && result.notFound.length > 0) {
        message.warning(`${result.notFound.length} records not found.`);
      }

      setBatchModalVisible(false);
      setSelectedRowKeys([]);
      fetchInboundRecords({ page: pagination.current });
    } catch (error) {
      console.error('Batch save failed:', error);
      const errorMessage = error instanceof Error ? error.message : 'Batch update failed';
      message.error(errorMessage);
    }
  };

  const handleBatchSupplierCodeChange = (value: string): void => {
    const supplier = partners.find((partner) => partner.code === value);
    if (supplier) {
      batchForm.setFieldsValue({
        supplier_short_name: supplier.short_name,
        supplier_full_name: supplier.full_name ?? null
      });
    }
    handleBatchPartnerOrProductChange();
  };

  const handleBatchSupplierShortNameChange = (value: string): void => {
    const supplier = partners.find((partner) => partner.short_name === value);
    if (supplier) {
      batchForm.setFieldsValue({
        supplier_code: supplier.code ?? null,
        supplier_full_name: supplier.full_name ?? null
      });
    }
    handleBatchPartnerOrProductChange();
  };

  const handleBatchProductCodeChange = (value: string): void => {
    const product = products.find((item) => item.code === value);
    if (product) {
      batchForm.setFieldsValue({
        product_model: product.product_model,
        product_category: product.category ?? null
      });
    }
    handleBatchPartnerOrProductChange();
  };

  const handleBatchProductModelChange = (value: string): void => {
    const product = products.find((item) => item.product_model === value);
    if (product) {
      batchForm.setFieldsValue({
        product_code: product.code ?? null,
        product_category: product.category ?? null
      });
    }
    handleBatchPartnerOrProductChange();
  };

  const handleBatchPriceOrQuantityChange = (): void => {
    const quantityValue = Number(batchForm.getFieldValue('quantity') ?? 0);
    const unitPriceValue = Number(batchForm.getFieldValue('unit_price') ?? 0);
    if (quantityValue && unitPriceValue) {
      batchForm.setFieldsValue({ total_price: quantityValue * unitPriceValue });
    }
  };

  const handleBatchPartnerOrProductChange = async (): Promise<void> => {
    if (batchManualPrice) {
      return;
    }

    const supplierShortNameValue = batchForm.getFieldValue('supplier_short_name') as
      string | undefined;
    const productModelValue = batchForm.getFieldValue('product_model') as string | undefined;
    const inboundDateValue = batchForm.getFieldValue('inbound_date') as Dayjs | undefined;

    if (!supplierShortNameValue || !productModelValue || !inboundDateValue) {
      setBatchPriceNotFound(false);
      return;
    }

    const supplier = partners.find((item) => item.short_name === supplierShortNameValue);
    const product = products.find((item) => item.product_model === productModelValue);
    if (!supplier || !product) {
      setBatchPriceNotFound(false);
      return;
    }

    const requestId = ++batchPriceLookupRequestId.current;
    setBatchPriceNotFound(false);

    try {
      const unitPrice = await lookupProductPrice({
        partnerShortName: supplierShortNameValue,
        productModel: productModelValue,
        date: inboundDateValue.format('YYYY-MM-DD')
      });

      if (requestId !== batchPriceLookupRequestId.current) {
        return;
      }

      if (unitPrice === null) {
        batchForm.setFieldsValue({ unit_price: undefined });
        setBatchPriceNotFound(true);
        return;
      }

      batchForm.setFieldsValue({ unit_price: unitPrice });
      handleBatchPriceOrQuantityChange();
    } catch (error) {
      if (requestId !== batchPriceLookupRequestId.current) {
        return;
      }

      console.error('Failed to look up product price:', error);
      batchForm.setFieldsValue({ unit_price: undefined });
      setBatchPriceNotFound(false);
      message.error(t('inbound.autoPriceFailed'));
    }
  };

  const handleFilter = (): void => {
    setPagination((prev: PaginationState) => ({
      ...prev,
      current: 1
    }));
    fetchInboundRecords({
      page: 1,
      supplier_short_name: filters.supplier_short_name,
      product_model: filters.product_model,
      start_date: filters.dateRange[0],
      end_date: filters.dateRange[1]
    });
  };

  const handleTableChange: TableProps<InboundRecord>['onChange'] = (
    paginationConfig,
    _filtersTable,
    sorterTable
  ) => {
    const sorterResult = Array.isArray(sorterTable)
      ? sorterTable[0]
      : (sorterTable as SorterResult<InboundRecord> | undefined);
    const field = typeof sorterResult?.field === 'string' ? sorterResult.field : undefined;
    const order =
      sorterResult?.order === 'ascend'
        ? 'asc'
        : sorterResult?.order === 'descend'
          ? 'desc'
          : undefined;

    setSorter({ field, order });
    setPagination((prev: PaginationState) => ({
      ...prev,
      current: paginationConfig.current ?? prev.current
    }));

    fetchInboundRecords({
      page: paginationConfig.current ?? 1,
      supplier_short_name: filters.supplier_short_name,
      product_model: filters.product_model,
      start_date: filters.dateRange[0],
      end_date: filters.dateRange[1],
      sort_field: field,
      sort_order: order
    });
  };

  return (
    <div className="page tone-green">
      <PageHeader
        eyebrow={t('nav.operations')}
        title={t('nav.inbound')}
        description={t('inbound.subtitle')}
        icon={<ArrowDownOutlined />}
        status={<PendingDraftLink direction="inbound" />}
        actions={
          canWrite || hasPermission('editor') ? (
            <>
              {hasPermission('editor') && (
                <ExportButton
                  size="large"
                  disabled={loading}
                  context={{
                    direction: 'inbound',
                    filters: exportFilters,
                    ids: selectedRowKeys.map(Number)
                  }}
                />
              )}
              {canWrite && (
                <Button
                  size="large"
                  className="batch-action-button"
                  icon={<EditOutlined />}
                  onClick={handleBatchEdit}
                  disabled={selectedRowKeys.length === 0}
                >
                  {`${t('inbound.batchEdit')}${
                    selectedRowKeys.length > 0 ? ` (${selectedRowKeys.length})` : ''
                  }`}
                </Button>
              )}
              {canWrite && (
                <Button size="large" type="primary" icon={<PlusOutlined />} onClick={handleAdd}>
                  {t('inbound.addInboundRecord')}
                </Button>
              )}
            </>
          ) : undefined
        }
      />

      <section className="page-card">
        <InboundFilter
          filters={filters}
          setFilters={setFilters}
          partners={partners}
          products={products}
          onFilter={handleFilter}
        />
        <PageListBar
          total={pagination.total}
          selectedCount={selectedRowKeys.length}
          onClearSelection={() => setSelectedRowKeys([])}
        />
        <InboundTable
          inboundRecords={inboundRecords}
          loading={loading}
          partners={partners}
          products={products}
          selectedRowKeys={selectedRowKeys}
          setSelectedRowKeys={setSelectedRowKeys}
          canWrite={canWrite}
          onEdit={handleEdit}
          onDelete={handleDelete}
          onTableChange={handleTableChange}
          pagination={{
            current: pagination.current,
            pageSize: pagination.pageSize,
            total: pagination.total,
            showQuickJumper: true,
            showSizeChanger: false
          }}
        />
      </section>

      {canWrite && (
        <InboundModal
          modalVisible={modalVisible}
          setModalVisible={setModalVisible}
          editingRecord={editingRecord}
          form={form}
          partners={partners}
          products={products}
          manualPrice={manualPrice}
          setManualPrice={setManualPrice}
          priceNotFound={priceNotFound}
          onSave={handleSave}
          onSupplierCodeChange={handleSupplierCodeChange}
          onSupplierShortNameChange={handleSupplierShortNameChange}
          onProductCodeChange={handleProductCodeChange}
          onProductModelChange={handleProductModelChange}
          onPartnerOrProductChange={handlePartnerOrProductChange}
          onPriceOrQuantityChange={handlePriceOrQuantityChange}
        />
      )}

      {canWrite && (
        <InboundBatchModal
          modalVisible={batchModalVisible}
          setModalVisible={setBatchModalVisible}
          selectedCount={selectedRowKeys.length}
          form={batchForm}
          partners={partners}
          products={products}
          manualPrice={batchManualPrice}
          setManualPrice={setBatchManualPrice}
          priceNotFound={batchPriceNotFound}
          onSave={handleBatchSave}
          onSupplierCodeChange={handleBatchSupplierCodeChange}
          onSupplierShortNameChange={handleSupplierShortNameChange}
          onProductCodeChange={handleProductCodeChange}
          onProductModelChange={handleProductModelChange}
          onPartnerOrProductChange={handleBatchPartnerOrProductChange}
          onPriceOrQuantityChange={handleBatchPriceOrQuantityChange}
        />
      )}
    </div>
  );
};

export default Inbound;
