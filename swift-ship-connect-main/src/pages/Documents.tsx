/**
 * Documents page — /documents
 *
 * Shows ALL documents for the current user:
 *   Carrier → driver docs + vehicle docs (per each driver/vehicle)
 *   Client  → order docs (per each active order)
 *   Admin   → pending review queue
 */

import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  FileText, User, Truck, Package, RefreshCw, Plus,
  CheckCircle2, AlertTriangle, Clock, XCircle, PenLine,
  ChevronDown, ChevronRight, Loader2, Globe
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  Collapsible, CollapsibleContent, CollapsibleTrigger
} from '@/components/ui/collapsible'
import { useFirebaseAuth } from '@/contexts/FirebaseAuthContext'
import { supabase } from '@/integrations/supabase/client'
import { DocumentCard } from '@/components/documents/DocumentCard'
import { DocumentsTab } from '@/components/documents/DocumentsTab'
import {
  DOC_TYPE_LABELS, REQUIRED_DOCS, CATEGORY_LABELS,
  type LogisticsDocument, type DocStatus
} from '@/types/documents'
import { DashboardLayout } from '@/components/layout/DashboardLayout'

// ── Status summary badge ──────────────────────────────────────────────────────
function StatusSummary({ docs }: { docs: LogisticsDocument[] }) {
  const counts = docs.reduce((acc, d) => {
    acc[d.status] = (acc[d.status] || 0) + 1
    return acc
  }, {} as Record<DocStatus, number>)

  const missing  = counts.missing  || 0
  const uploaded = counts.uploaded || 0
  const approved = counts.approved || 0
  const rejected = counts.rejected || 0
  const signed   = counts.signed   || 0

  return (
    <div className="flex gap-1.5 flex-wrap">
      {missing  > 0 && <Badge variant="outline"   className="text-amber-600 border-amber-300 gap-1"><AlertTriangle className="h-3 w-3"/>{missing} не загружено</Badge>}
      {uploaded > 0 && <Badge variant="secondary"              className="gap-1"><Clock        className="h-3 w-3"/>{uploaded} на проверке</Badge>}
      {rejected > 0 && <Badge variant="destructive"            className="gap-1"><XCircle      className="h-3 w-3"/>{rejected} отклонено</Badge>}
      {approved > 0 && <Badge className="bg-green-600 gap-1">                   <CheckCircle2 className="h-3 w-3"/>{approved} одобрено</Badge>}
      {signed   > 0 && <Badge className="bg-purple-600 gap-1">                  <PenLine      className="h-3 w-3"/>{signed} подписано</Badge>}
    </div>
  )
}

// ── Build placeholder docs list ───────────────────────────────────────────────
function buildPlaceholders(
  existing: LogisticsDocument[],
  category: 'cargo' | 'driver' | 'vehicle',
  context: { orderId?: string; driverId?: string; vehicleId?: string }
): LogisticsDocument[] {
  const required = REQUIRED_DOCS[category]
  const result: LogisticsDocument[] = []

  for (const dtype of required) {
    const found = existing.find(d => d.doc_type === dtype && d.doc_category === category)
    if (found) {
      result.push(found)
    } else {
      result.push({
        id: `placeholder-${category}-${dtype}`,
        doc_category: category,
        doc_type: dtype,
        status: 'missing',
        is_required: true,
        order_id:   context.orderId,
        driver_id:  context.driverId,
        vehicle_id: context.vehicleId,
        created_at: '',
        updated_at: '',
      } as LogisticsDocument)
    }
  }

  // Also include any uploaded docs not in required list
  for (const doc of existing) {
    if (doc.doc_category === category && !required.includes(doc.doc_type)) {
      result.push(doc)
    }
  }

  return result
}

// ── Driver Section ────────────────────────────────────────────────────────────
function DriverSection({ driver, canUpload }: { driver: any; canUpload: boolean }) {
  const [open, setOpen] = useState(true)
  const [docs, setDocs] = useState<LogisticsDocument[]>([])
  const [loading, setLoading] = useState(true)

  const load = async () => {
    setLoading(true)
    const { data } = await supabase
      .from('logistics_documents')
      .select('*')
      .eq('driver_id', driver.id)
      .eq('doc_category', 'driver')
    setDocs(data || [])
    setLoading(false)
  }

  useEffect(() => { load() }, [driver.id])

  const allDocs = buildPlaceholders(docs, 'driver', { driverId: driver.id })

  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <CollapsibleTrigger asChild>
        <div className="flex items-center justify-between p-3 rounded-lg bg-muted/40 hover:bg-muted cursor-pointer">
          <div className="flex items-center gap-3">
            {open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
            <User className="h-4 w-4 text-blue-500" />
            <span className="font-medium text-sm">{driver.full_name}</span>
            {driver.license_number && (
              <span className="text-xs text-muted-foreground">ВУ: {driver.license_number}</span>
            )}
          </div>
          {!loading && <StatusSummary docs={allDocs} />}
        </div>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div className="grid gap-2 mt-2 ml-7">
          {loading ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground py-2">
              <Loader2 className="h-4 w-4 animate-spin" /> Загрузка...
            </div>
          ) : (
            allDocs.map(doc => (
              <DocumentCard
                key={doc.id}
                document={doc}
                driverId={driver.id}
                canUpload={canUpload}
                canSign={false}
                onUploaded={load}
              />
            ))
          )}
        </div>
      </CollapsibleContent>
    </Collapsible>
  )
}

// ── Vehicle Section ───────────────────────────────────────────────────────────
function VehicleSection({ vehicle, canUpload }: { vehicle: any; canUpload: boolean }) {
  const [open, setOpen] = useState(true)
  const [docs, setDocs] = useState<LogisticsDocument[]>([])
  const [loading, setLoading] = useState(true)

  const load = async () => {
    setLoading(true)
    const { data } = await supabase
      .from('logistics_documents')
      .select('*')
      .eq('vehicle_id', vehicle.id)
      .eq('doc_category', 'vehicle')
    setDocs(data || [])
    setLoading(false)
  }

  useEffect(() => { load() }, [vehicle.id])

  const allDocs = buildPlaceholders(docs, 'vehicle', { vehicleId: vehicle.id })

  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <CollapsibleTrigger asChild>
        <div className="flex items-center justify-between p-3 rounded-lg bg-muted/40 hover:bg-muted cursor-pointer">
          <div className="flex items-center gap-3">
            {open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
            <Truck className="h-4 w-4 text-green-500" />
            <span className="font-medium text-sm">{vehicle.plate_number}</span>
            {vehicle.model && (
              <span className="text-xs text-muted-foreground">{vehicle.model} {vehicle.year || ''}</span>
            )}
          </div>
          {!loading && <StatusSummary docs={allDocs} />}
        </div>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div className="grid gap-2 mt-2 ml-7">
          {loading ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground py-2">
              <Loader2 className="h-4 w-4 animate-spin" /> Загрузка...
            </div>
          ) : (
            allDocs.map(doc => (
              <DocumentCard
                key={doc.id}
                document={doc}
                vehicleId={vehicle.id}
                canUpload={canUpload}
                canSign={false}
                onUploaded={load}
              />
            ))
          )}
        </div>
      </CollapsibleContent>
    </Collapsible>
  )
}

// ── Order Section ─────────────────────────────────────────────────────────────
function OrderSection({ order, role }: { order: any; role: string }) {
  const [open, setOpen] = useState(false)
  const [docs, setDocs] = useState<LogisticsDocument[]>([])
  const [loading, setLoading] = useState(false)

  const load = async () => {
    if (!loading && docs.length === 0) {
      setLoading(true)
      const { data } = await supabase
        .from('logistics_documents')
        .select('*')
        .eq('order_id', order.id)
        .eq('doc_category', 'cargo')
      setDocs(data || [])
      setLoading(false)
    }
  }

  const handleOpen = (val: boolean) => {
    setOpen(val)
    if (val) load()
  }

  const allDocs = buildPlaceholders(docs, 'cargo', { orderId: order.id })

  return (
    <Collapsible open={open} onOpenChange={handleOpen}>
      <CollapsibleTrigger asChild>
        <div className="flex items-center justify-between p-3 rounded-lg bg-muted/40 hover:bg-muted cursor-pointer">
          <div className="flex items-center gap-3">
            {open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
            <Package className="h-4 w-4 text-orange-500" />
            <span className="font-medium text-sm">{order.cargo_type}</span>
            <span className="text-xs text-muted-foreground">
              {order.pickup_address?.split(',')[0]} → {order.delivery_address?.split(',')[0]}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="text-xs">{order.status}</Badge>
            {docs.length > 0 && <StatusSummary docs={allDocs} />}
          </div>
        </div>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div className="grid gap-2 mt-2 ml-7">
          {loading ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground py-2">
              <Loader2 className="h-4 w-4 animate-spin" /> Загрузка...
            </div>
          ) : (
            allDocs.map(doc => (
              <DocumentCard
                key={doc.id}
                document={doc}
                orderId={order.id}
                canUpload={role === 'carrier' || role === 'admin'}
                canSign={role === 'carrier' || role === 'admin'}
                onUploaded={load}
                onSigned={load}
              />
            ))
          )}
        </div>
      </CollapsibleContent>
    </Collapsible>
  )
}

// ── Main page ─────────────────────────────────────────────────────────────────
export default function Documents() {
  const { user, role } = useFirebaseAuth()
  const navigate = useNavigate()

  const [drivers, setDrivers]   = useState<any[]>([])
  const [vehicles, setVehicles] = useState<any[]>([])
  const [orders, setOrders]     = useState<any[]>([])
  const [loading, setLoading]   = useState(true)

  useEffect(() => {
    if (!user) return
    const load = async () => {
      setLoading(true)
      if (role === 'carrier' || role === 'admin') {
        const [{ data: drvs }, { data: vhcls }] = await Promise.all([
          supabase.from('drivers').select('*').eq('user_id', user.uid),
          supabase.from('vehicles').select('*').eq('carrier_user_id', user.uid),
        ])
        setDrivers(drvs || [])
        setVehicles(vhcls || [])
      }
      if (role === 'client' || role === 'admin') {
        const { data: ords } = await supabase
          .from('orders')
          .select('id, cargo_type, pickup_address, delivery_address, status, created_at')
          .eq('client_id', user.uid)
          .order('created_at', { ascending: false })
          .limit(20)
        setOrders(ords || [])
      }
      setLoading(false)
    }
    load()
  }, [user, role])

  if (!user) {
    return (
      <DashboardLayout>
        <div className="flex items-center justify-center h-64">
          <p className="text-muted-foreground">Войдите для просмотра документов</p>
        </div>
      </DashboardLayout>
    )
  }

  return (
    <DashboardLayout>
      <div className="max-w-4xl mx-auto space-y-6 p-4">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2">
              <FileText className="h-6 w-6 text-primary" />
              Документы
            </h1>
            <p className="text-sm text-muted-foreground mt-0.5">
              Загрузка, проверка и подписание логистических документов
            </p>
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center h-40">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
          </div>
        ) : (
          <Tabs defaultValue={role === 'carrier' ? 'driver' : role === 'client' ? 'orders' : 'driver'}>
            <TabsList className="grid w-full grid-cols-4">
              <TabsTrigger value="driver"        className="gap-1.5"><User    className="h-4 w-4"/>Водители</TabsTrigger>
              <TabsTrigger value="vehicle"       className="gap-1.5"><Truck   className="h-4 w-4"/>Транспорт</TabsTrigger>
              <TabsTrigger value="orders"        className="gap-1.5"><Package className="h-4 w-4"/>Заказы</TabsTrigger>
              <TabsTrigger value="international" className="gap-1.5"><Globe   className="h-4 w-4"/>Межд.</TabsTrigger>
            </TabsList>

            {/* ── DRIVER DOCS ── */}
            <TabsContent value="driver" className="space-y-3 mt-4">
              <div className="flex items-center justify-between">
                <h2 className="font-semibold text-sm text-muted-foreground uppercase tracking-wide">
                  Документы водителей
                </h2>
                {(role === 'carrier' || role === 'admin') && (
                  <Button size="sm" variant="outline" onClick={() => navigate('/dashboard')}>
                    <Plus className="h-3.5 w-3.5 mr-1.5" />
                    Добавить водителя
                  </Button>
                )}
              </div>

              {drivers.length === 0 ? (
                <Card>
                  <CardContent className="py-10 text-center">
                    <User className="h-10 w-10 text-muted-foreground mx-auto mb-3" />
                    <p className="text-muted-foreground">Водители не добавлены</p>
                    <p className="text-sm text-muted-foreground mt-1">
                      Добавьте водителя в разделе Дашборд → Водители
                    </p>
                  </CardContent>
                </Card>
              ) : (
                <div className="space-y-3">
                  {drivers.map(driver => (
                    <DriverSection
                      key={driver.id}
                      driver={driver}
                      canUpload={role === 'carrier' || role === 'admin'}
                    />
                  ))}
                </div>
              )}
            </TabsContent>

            {/* ── VEHICLE DOCS ── */}
            <TabsContent value="vehicle" className="space-y-3 mt-4">
              <div className="flex items-center justify-between">
                <h2 className="font-semibold text-sm text-muted-foreground uppercase tracking-wide">
                  Документы транспорта
                </h2>
                {(role === 'carrier' || role === 'admin') && (
                  <Button size="sm" variant="outline" onClick={() => navigate('/dashboard')}>
                    <Plus className="h-3.5 w-3.5 mr-1.5" />
                    Добавить ТС
                  </Button>
                )}
              </div>

              {vehicles.length === 0 ? (
                <Card>
                  <CardContent className="py-10 text-center">
                    <Truck className="h-10 w-10 text-muted-foreground mx-auto mb-3" />
                    <p className="text-muted-foreground">Транспорт не добавлен</p>
                    <p className="text-sm text-muted-foreground mt-1">
                      Добавьте ТС в разделе Дашборд → Транспорт
                    </p>
                  </CardContent>
                </Card>
              ) : (
                <div className="space-y-3">
                  {vehicles.map(vehicle => (
                    <VehicleSection
                      key={vehicle.id}
                      vehicle={vehicle}
                      canUpload={role === 'carrier' || role === 'admin'}
                    />
                  ))}
                </div>
              )}
            </TabsContent>

            {/* ── ORDER DOCS ── */}
            <TabsContent value="orders" className="space-y-3 mt-4">
              <h2 className="font-semibold text-sm text-muted-foreground uppercase tracking-wide">
                Документы заказов
              </h2>

              {orders.length === 0 ? (
                <Card>
                  <CardContent className="py-10 text-center">
                    <Package className="h-10 w-10 text-muted-foreground mx-auto mb-3" />
                    <p className="text-muted-foreground">Заказов пока нет</p>
                    <Button className="mt-3" onClick={() => navigate('/dashboard')}>
                      Создать заказ
                    </Button>
                  </CardContent>
                </Card>
              ) : (
                <div className="space-y-2">
                  {orders.map(order => (
                    <OrderSection
                      key={order.id}
                      order={order}
                      role={role || 'client'}
                    />
                  ))}
                </div>
              )}
            </TabsContent>

            {/* ── INTERNATIONAL DOCS ── */}
            <TabsContent value="international" className="space-y-3 mt-4">
              <div className="flex items-center gap-2 mb-2">
                <Globe className="h-5 w-5 text-blue-500" />
                <h2 className="font-semibold text-sm text-muted-foreground uppercase tracking-wide">
                  Документы для международных перевозок
                </h2>
              </div>

              <div className="rounded-xl border border-blue-200 bg-blue-50 dark:bg-blue-950/20 dark:border-blue-800 p-4">
                <p className="text-sm text-blue-700 dark:text-blue-300 font-medium mb-3">
                  Обязательные документы при пересечении государственной границы:
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {[
                    { icon: "📄", name: "CMR Накладная", desc: "Международная товарно-транспортная накладная. Обязательна для всех автоперевозок между странами конвенции CMR.", required: true },
                    { icon: "📋", name: "TIR Карнет", desc: "Документ таможенного транзита. Позволяет перевозить грузы через несколько стран без промежуточного таможенного досмотра.", required: false },
                    { icon: "🏛️", name: "Таможенная декларация (ГТД)", desc: "Декларирование груза при экспорте/импорте. Оформляется таможенным брокером.", required: true },
                    { icon: "🌐", name: "Сертификат происхождения", desc: "Подтверждает страну производства товара. Необходим для применения тарифных льгот (форма СТ-1 для СНГ, EUR.1 для ЕС).", required: true },
                    { icon: "💼", name: "Коммерческий инвойс", desc: "Счёт-фактура от продавца с точным описанием товара, стоимостью и условиями поставки (Incoterms).", required: true },
                    { icon: "📦", name: "Упаковочный лист (Packing List)", desc: "Детальный перечень всех мест груза с указанием веса и содержимого каждого места.", required: true },
                    { icon: "📤", name: "Экспортная декларация", desc: "Подаётся в таможню страны отправления. Подтверждает правомерность вывоза товара.", required: false },
                    { icon: "🌿", name: "Фитосанитарный сертификат", desc: "Требуется при перевозке растительной продукции, зерна, фруктов и овощей.", required: false },
                  ].map((doc) => (
                    <div key={doc.name} className="flex gap-3 p-3 rounded-lg bg-white dark:bg-background border border-blue-100 dark:border-blue-900">
                      <span className="text-2xl">{doc.icon}</span>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-medium text-sm">{doc.name}</span>
                          {doc.required ? (
                            <Badge className="bg-red-100 text-red-700 border-red-200 text-xs">Обязателен</Badge>
                          ) : (
                            <Badge variant="outline" className="text-xs">По ситуации</Badge>
                          )}
                        </div>
                        <p className="text-xs text-muted-foreground mt-1">{doc.desc}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <Card className="bg-amber-50 dark:bg-amber-950/20 border-amber-200 dark:border-amber-800">
                <CardContent className="py-3 px-4">
                  <p className="text-xs font-medium text-amber-700 dark:text-amber-300 mb-2">⚡ Важно для перевозчиков:</p>
                  <ul className="text-xs text-amber-700 dark:text-amber-400 space-y-1">
                    <li>• CMR накладная оформляется в 3 экземплярах: отправитель, получатель, перевозчик</li>
                    <li>• TIR карнет требует наличия разрешения от АСМАП / национальной ассоциации</li>
                    <li>• Для перевозок в/из ЕС — обязателен код EORI и предварительное уведомление</li>
                    <li>• ADR сертификат обязателен для перевозки опасных грузов классов 1-9</li>
                  </ul>
                </CardContent>
              </Card>
            </TabsContent>

          </Tabs>
        )}

        {/* Legend */}
        <Card className="bg-muted/30">
          <CardContent className="py-3 px-4">
            <p className="text-xs font-medium text-muted-foreground mb-2">Обязательные документы для перевозки:</p>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs text-muted-foreground">
              <div>
                <p className="font-medium text-foreground mb-1">📦 Груз</p>
                <ul className="space-y-0.5">
                  <li>• Накладная (ТТН)</li>
                  <li>• Счёт-фактура</li>
                  <li>• Договор перевозки</li>
                  <li>• Акт приёма-передачи</li>
                </ul>
              </div>
              <div>
                <p className="font-medium text-foreground mb-1">👤 Водитель</p>
                <ul className="space-y-0.5">
                  <li>• Водительское удостоверение</li>
                  <li>• Паспорт</li>
                  <li>• Медицинская справка</li>
                  <li>• Карточка водителя</li>
                  <li>• Трудовой договор</li>
                </ul>
              </div>
              <div>
                <p className="font-medium text-foreground mb-1">🚛 Транспорт</p>
                <ul className="space-y-0.5">
                  <li>• Свидетельство о регистрации</li>
                  <li>• Страховой полис</li>
                  <li>• Технический осмотр</li>
                  <li>• Путевой лист</li>
                </ul>
              </div>
              <div>
                <p className="font-medium text-blue-600 mb-1">🌍 Международные</p>
                <ul className="space-y-0.5 text-blue-600">
                  <li>• CMR накладная</li>
                  <li>• Таможенная декларация</li>
                  <li>• Сертификат происхождения</li>
                  <li>• Коммерческий инвойс</li>
                </ul>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </DashboardLayout>
  )
}
