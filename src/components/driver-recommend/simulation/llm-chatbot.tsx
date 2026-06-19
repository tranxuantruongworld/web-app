import { useState, useEffect, useRef, useMemo } from 'react';
import { useSimulationStore } from '@/stores/simulation-store';
import type { SimDriver } from '@/stores/simulation-store';
import { haversineDistance } from '@/components/driver-recommend/simulation/utils';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';
import {
  Bot,
  Send,
  Sparkles,
  User,
  X,
  Loader2,
  ChevronDown,
  Car,
  Bike,
} from 'lucide-react';
import * as h3 from 'h3-js';

interface Message {
  role: 'user' | 'assistant';
  content: string;
  timestamp: Date;
}

export function LlmChatbot() {
  const {
    drivers,
    orders,
    hexes,
    weather,
    repositionAlgorithmId,
    config,
    selectedDriverId,
    setSelectedDriverId,
    isABTestMode,
  } = useSimulationStore();

  const [isChatOpen, setIsChatOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputVal, setInputVal] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [showDriverDropdown, setShowDriverDropdown] = useState(false);

  // Auto open chat when a driver is selected from the map
  useEffect(() => {
    if (selectedDriverId) {
      const timer = setTimeout(() => {
        setIsChatOpen(true);
      }, 0);
      return () => clearTimeout(timer);
    }
  }, [selectedDriverId]);

  const chatEndRef = useRef<HTMLDivElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Find currently selected driver
  const selectedDriver = useMemo(() => {
    return drivers.find((d) => d.driver_id === selectedDriverId) || null;
  }, [drivers, selectedDriverId]);

  // Click outside handler for driver dropdown
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target as Node)
      ) {
        setShowDriverDropdown(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Format currency helper
  const formatCurrency = (val: number) => {
    return new Intl.NumberFormat('vi-VN', {
      style: 'currency',
      currency: 'VND',
    }).format(val);
  };

  // Scroll to bottom of chat
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isTyping]);

  // Load welcome message when selected driver changes
  useEffect(() => {
    let timer: NodeJS.Timeout;
    if (selectedDriver) {
      const cohortText =
        selectedDriver.cohort === 'TREATMENT'
          ? `nhóm TREATMENT (nhận gợi ý định vị qua thuật toán ${repositionAlgorithmId.toUpperCase()})`
          : 'nhóm CONTROL (đối chứng, tự trôi/đứng yên)';

      const newWelcomeMsg = {
        role: 'assistant' as const,
        content: `🤖 Chào bạn! Tôi là **Trợ lý AI Điều phối**. 

Tôi đã kết nối thành công với tài xế **${selectedDriver.name}** (Mã xe: \`${selectedDriver.driver_id}\`, loại xe: **${selectedDriver.vehicle_type === 'car' ? '🚗 Ô tô' : '🏍️ Xe máy'}**), thuộc **${cohortText}**.

Tôi có thể giải thích chi tiết vì sao tài xế nhận được đơn hàng, tình hình doanh thu, hoặc phân tích Cung - Cầu xung quanh vị trí xe. Bạn muốn tôi trợ giúp điều gì?`,
        timestamp: new Date(),
      };

      timer = setTimeout(() => {
        setMessages([newWelcomeMsg]);
        setIsTyping(false);
      }, 0);
    } else {
      timer = setTimeout(() => {
        setMessages([]);
        setIsTyping(false);
      }, 0);
    }
    return () => clearTimeout(timer);
  }, [selectedDriverId, selectedDriver, repositionAlgorithmId]);

  // Preset chips
  const PRESET_QUESTIONS = [
    'Tại sao xe này nhận đơn vừa rồi?',
    'Báo cáo doanh thu & đơn hàng',
    'Kiểm tra Cung - Cầu xung quanh',
    'Gợi ý nâng cao thu nhập',
  ];

  // Helper function to render simple markdown bolds and bullets
  const renderMessageContent = (text: string) => {
    return text.split('\n').map((line, li) => {
      // Split bold markers **text**
      const parts = line.split(/(\*\*[^*]+\*\*)/g);
      const rendered = parts.map((part, pi) => {
        if (part.startsWith('**') && part.endsWith('**')) {
          return (
            <strong
              key={pi}
              className="font-semibold text-foreground dark:text-white"
            >
              {part.slice(2, -2)}
            </strong>
          );
        }
        return <span key={pi}>{part}</span>;
      });

      return (
        <div
          key={li}
          className={line.trim() === '' ? 'h-2' : 'min-h-[1.25rem]'}
        >
          {rendered}
        </div>
      );
    });
  };

  // Contextual Response Generator (Fact-Based)
  const getContextualResponse = (query: string): string => {
    if (!selectedDriver) return 'Vui lòng chọn một tài xế để phân tích.';

    const lowerQuery = query.toLowerCase().trim();
    const dId = selectedDriver.driver_id;
    const dName = selectedDriver.name;
    const currentHexId = selectedDriver.current_hex;

    // 1. Why did this driver get the last order?
    if (
      lowerQuery.includes('tại sao nhận đơn') ||
      lowerQuery.includes('tại sao có đơn') ||
      lowerQuery.includes('lý do nhận đơn') ||
      lowerQuery.includes('đơn vừa rồi') ||
      lowerQuery.includes('nhận đơn')
    ) {
      if (selectedDriver.active_order_id) {
        const order = orders.find(
          (o) => o.order_id === selectedDriver.active_order_id
        );
        if (order) {
          const pickupDist = haversineDistance(
            selectedDriver.coordinates,
            order.origin_coords
          );
          const destDist = haversineDistance(
            order.origin_coords,
            order.dest_coords
          );

          return `🤖 **Giải thích lý do ghép đơn (Dispatch Explanation)** cho xe **${dName}**:

• **Đơn hàng được ghép**: \`${order.order_id}\` (Trạng thái hiện tại: **${order.status}**).
• **Vị trí đón khách**: Hex **${order.origin_hex}** (quãng đường đón khách là **${pickupDist.toFixed(2)} km**).
• **Vị trí trả khách**: Hex **${order.dest_hex}** (quãng đường đi khách là **${destDist.toFixed(2)} km**).
• **Doanh thu giá cước**: **${formatCurrency(order.fare)}** (bao gồm giá mở cửa ${formatCurrency(config.baseFare)} + cước phí ${formatCurrency(config.farePerKm)}/km).

📝 **Lý do hệ thống chọn xe này**:
1. Xe của bạn ở trạng thái **ONLINE** và đang **RẢNH** (không bận đơn khác).
2. Xe cách điểm đón khách **${pickupDist.toFixed(2)} km** — nằm trong giới hạn bán kính ghép đơn tối đa là **${config.maxDispatchRadiusKm} km**.
3. Theo thuật toán điều phối **Batch Greedy Dispatch**, xe của bạn là **phương tiện gần khách hàng nhất** tại thời điểm đơn hàng được gửi lên.
4. Loại phương tiện của bạn (**${selectedDriver.vehicle_type === 'car' ? 'Ô tô' : 'Xe máy'}**) hoàn toàn phù hợp với yêu cầu đặt xe.`;
        }
      }

      // If no active order, check if they completed any order recently
      const completedOrders = orders.filter(
        (o) => o.assigned_driver_id === dId && o.status === 'COMPLETED'
      );

      if (completedOrders.length > 0) {
        const lastOrder = completedOrders[completedOrders.length - 1]!;
        const destDist = haversineDistance(
          lastOrder.origin_coords,
          lastOrder.dest_coords
        );
        return `🤖 **Thông tin về đơn hàng đã hoàn thành gần nhất** của xe **${dName}**:

• **Đơn hàng**: \`${lastOrder.order_id}\` (Trạng thái: **COMPLETED**).
• **Điểm đón**: Hex **${lastOrder.origin_hex}** -> **Điểm trả**: Hex **${lastOrder.dest_hex}** (${destDist.toFixed(2)} km).
• **Doanh thu đạt được**: **${formatCurrency(lastOrder.fare)}**.

📝 **Lý do xe nhận đơn này trước đó**: 
Vào tick **${lastOrder.created_tick}**, xe của bạn là tài xế trực tuyến rảnh gần điểm đón khách nhất. Hệ thống đã chọn bạn để tối ưu thời gian đón khách (ETA).`;
      }

      return `🤖 Xe **${dName}** hiện **chưa nhận được đơn hàng nào** trong phiên mô phỏng này.
• Trạng thái hiện tại: **${selectedDriver.status}** tại Hex **${currentHexId}**.
• Thời gian đứng chờ rảnh: **${selectedDriver.idle_duration} ticks**.

💡 **Giải thích**: Không có đơn hàng PENDING nào xuất hiện trong phạm vi bán kính tối đa của xe (**${config.maxDispatchRadiusKm} km**), hoặc các đơn hàng gần đó đã được phân bổ cho tài xế khác có khoảng cách gần điểm đón hơn.`;
    }

    // 2. Active status, revenue & performance metrics
    if (
      lowerQuery.includes('doanh thu') ||
      lowerQuery.includes('thu nhập') ||
      lowerQuery.includes('tiền') ||
      lowerQuery.includes('hoạt động') ||
      lowerQuery.includes('báo cáo') ||
      lowerQuery.includes('hiệu suất')
    ) {
      const idleTicks = selectedDriver.total_idle_ticks || 0;
      const cruiseTicks = selectedDriver.total_cruising_ticks || 0;
      const totalTicks =
        idleTicks +
        cruiseTicks +
        (selectedDriver.status === 'IN_TRIP' ? 10 : 0); // approximate
      const activeRatio =
        totalTicks > 0 ? ((totalTicks - idleTicks) / totalTicks) * 100 : 0;

      const statusText = (() => {
        if (selectedDriver.status === 'OFFLINE')
          return '⚪ Ngoại tuyến (Offline)';
        if (selectedDriver.status === 'IN_TRIP')
          return '🔵 Đang thực hiện chuyến đi (In Trip)';
        if (selectedDriver.status === 'ONLINE') {
          if (selectedDriver.active_rec_hex_id)
            return '🟣 Trực tuyến (Di chuyển định vị lại)';
          const isTreatment =
            !isABTestMode || selectedDriver.cohort === 'TREATMENT';
          return isTreatment
            ? '🟡 Trực tuyến (Đủ ĐK gợi ý / Recommend)'
            : '🟢 Trực tuyến (Rảnh chờ đơn)';
        }
        return '⚪ Ngoại tuyến (Offline)';
      })();

      return `📊 **Báo cáo hiệu suất & Doanh thu** - Tài xế **${dName}**:

• **Trạng thái**: ${statusText}
• **Tổng số đơn hoàn thành**: **${selectedDriver.cumulative_orders} đơn**
• **Tổng doanh thu**: **${formatCurrency(selectedDriver.cumulative_revenue)}**
• **Quãng đường di chuyển**: **${(selectedDriver.total_distance_km || 0).toFixed(2)} km**
• **Doanh thu trên mỗi km**: **${formatCurrency(selectedDriver.cumulative_revenue / (selectedDriver.total_distance_km || 1))}/km**
• **Phân bổ thời gian**:
  - Đứng rảnh (Idle): **${idleTicks} ticks**
  - Chạy tìm khách (Cruising): **${cruiseTicks} ticks**
  - Tỷ lệ hoạt động hữu ích: **${activeRatio.toFixed(1)}%**
• **Phân nhóm thử nghiệm**: **${selectedDriver.cohort || 'CONTROL'}**`;
    }

    // 3. Supply & demand analysis
    if (
      lowerQuery.includes('cung cầu') ||
      lowerQuery.includes('cung-cầu') ||
      lowerQuery.includes('xung quanh') ||
      lowerQuery.includes('bản đồ') ||
      lowerQuery.includes('khu vực') ||
      lowerQuery.includes('hex') ||
      lowerQuery.includes('thị trường')
    ) {
      const currentHex = hexes.find((h) => h.hex_id === currentHexId);

      if (!currentHex) {
        return `🤖 Không tìm thấy thông tin chi tiết cho khu vực Hex **${currentHexId}**.`;
      }

      // Find nearby hexes and check for best opportunity
      const neighbors = h3.gridDisk(currentHexId, 2);
      const bestHex = hexes
        .filter(
          (h) => neighbors.includes(h.hex_id) && h.hex_id !== currentHexId
        )
        .sort((a, b) => b.opportunity_score - a.opportunity_score)[0];

      let advice = '';
      if (bestHex && bestHex.opportunity_score > currentHex.opportunity_score) {
        const dist = h3.gridDistance(currentHexId, bestHex.hex_id);
        advice = `\n\n💡 **Gợi ý**: Cách bạn **${dist} ring H3** có Hex **${bestHex.hex_id}** đang có điểm cơ hội rất cao (**${bestHex.opportunity_score}/100**). Bạn nên di chuyển về khu vực đó để đón đầu nhu cầu đặt xe.`;
      } else {
        advice = `\n\n💡 **Gợi ý**: Vị trí Hex hiện tại của bạn đang là điểm tối ưu nhất trong khu vực bán kính lân cận. Hãy giữ nguyên vị trí đỗ để chờ đơn ghép.`;
      }

      return `📍 **Phân tích Cung - Cầu tại vị trí hiện tại (Hex ${currentHexId})**:

• **Thời tiết hiện tại**: ${weather === 'heavy_rain' ? '🌧️ Mưa lớn (Nhu cầu cao)' : weather === 'light_rain' ? '🌦️ Mưa nhẹ' : '☀️ Nắng ráo (Bình thường)'}
• **Điểm cơ hội (Opportunity Score)**: **${currentHex.opportunity_score}/100**
  - Đánh giá: ${currentHex.opportunity_score >= 75 ? '🔴 Nhu cầu vượt trội (Thiếu xe trầm trọng)' : currentHex.opportunity_score >= 50 ? '🟡 Cân bằng' : '🟢 Thừa xe (Nhu cầu thấp)'}
• **Số liệu Cung - Cầu khu vực**:
  - Số đơn hàng đặt xe dự kiến: **${currentHex.demand_car}**
  - Số tài xế rảnh tại chỗ: **${currentHex.supply_car}** xe
  - Chênh lệch Cung - Cầu: **${currentHex.demand_car - currentHex.supply_car >= 0 ? `+${currentHex.demand_car - currentHex.supply_car} (Thiếu xe)` : `${currentHex.demand_car - currentHex.supply_car} (Dư xe)`}**${advice}`;
    }

    // 4. Relocation / Earning advice
    if (
      lowerQuery.includes('gợi ý') ||
      lowerQuery.includes('thu nhập') ||
      lowerQuery.includes('nâng cao') ||
      lowerQuery.includes('khuyên') ||
      lowerQuery.includes('làm sao') ||
      lowerQuery.includes('định vị')
    ) {
      if (selectedDriver.status === 'IN_TRIP') {
        return `🤖 Bác tài **${dName}** hiện **đang thực hiện chuyến đi** (IN_TRIP).
Hãy tập trung lái xe an toàn để đưa hành khách đến điểm trả khách! Sau khi hoàn thành chuyến đi, hệ thống sẽ tự động quét và phân tích điểm đỗ tối ưu để khuyên bác tài tiếp theo.`;
      }

      const isTreatment = selectedDriver.cohort === 'TREATMENT';

      if (isTreatment) {
        if (selectedDriver.active_rec_hex_id) {
          return `🤖 Xe của bạn thuộc nhóm **TREATMENT** (có gợi ý định vị tự động từ hệ thống).

📍 **Chỉ dẫn di chuyển hiện tại**:
• Bạn đang được điều hướng đến Hex **${selectedDriver.active_rec_hex_id}** (thuật toán: **${repositionAlgorithmId.toUpperCase()}**).
• Hành vi tuân thủ gợi ý của bạn giúp hệ thống điều tiết luồng xe thông minh, giảm thời gian đứng rảnh (**idle duration**) từ đó nâng cao thu nhập trung bình hơn **15% - 25%** so với việc di chuyển tự do.

👉 Hãy lái xe di chuyển theo vạch chỉ dẫn màu tím trên bản đồ để hướng về điểm đích gợi ý. Vùng đích đó đang có lượng khách chờ xe máy/ô tô rất tiềm năng!`;
        } else {
          return `🤖 Xe của bạn thuộc nhóm **TREATMENT**.
Hiện tại hệ thống chưa phát ra gợi ý di chuyển mới vì khu vực đỗ Hex **${currentHexId}** của bác tài đang hoạt động tốt hoặc các vùng lân cận chưa đủ điều kiện tối ưu để chuyển dịch. Bác tài tạm thời hãy đỗ tại chỗ để chờ ghép đơn hoặc chờ cập nhật định vị tiếp theo.`;
        }
      } else {
        return `🤖 Xe của bạn thuộc nhóm đối chứng **CONTROL** (Không nhận gợi ý định vị thông minh từ hệ thống).

Vị trí của bạn (Hex **${currentHexId}**) có Opportunity Score là **${hexes.find((h) => h.hex_id === currentHexId)?.opportunity_score || 0}/100**.

💡 **Lời khuyên nâng cao thu nhập cho nhóm CONTROL**:
• Hãy chú ý quan sát các **vùng màu đỏ (Opportunity cao)** trên bản đồ. Đó là nơi có nhu cầu đặt xe cao mà thiếu tài xế.
• Bác tài hãy chủ động tự di chuyển (cruise) xe về gần các khu vực đỏ/cam để tăng xác suất nổ đơn. Đứng yên tại các vùng màu xanh lá (Opportunity thấp) sẽ kéo dài thời gian chờ rảnh và giảm thu nhập đáng kể.`;
      }
    }

    // Default chit chat
    if (
      lowerQuery.includes('chào') ||
      lowerQuery.includes('hi') ||
      lowerQuery.includes('hello') ||
      lowerQuery.includes('cám ơn') ||
      lowerQuery.includes('cảm ơn')
    ) {
      return `👋 Chào bác tài! Tôi là trợ lý AI điều phối xe của bạn. 
Tôi có thể hỗ trợ giải thích lý do ghép đơn hàng vừa rồi, phân tích cung cầu, hoặc đưa ra các lời khuyên định vị giúp tăng doanh thu. Bạn muốn hỏi gì?`;
    }

    // General fallback
    const statusText = (() => {
      if (selectedDriver.status === 'OFFLINE') return 'Ngoại tuyến (Offline)';
      if (selectedDriver.status === 'IN_TRIP')
        return 'Đang thực hiện chuyến đi (In Trip)';
      if (selectedDriver.status === 'ONLINE') {
        if (selectedDriver.active_rec_hex_id)
          return 'Trực tuyến (Di chuyển định vị lại)';
        const isTreatment =
          !isABTestMode || selectedDriver.cohort === 'TREATMENT';
        return isTreatment
          ? 'Trực tuyến (Đủ ĐK gợi ý / Recommend)'
          : 'Trực tuyến (Rảnh chờ đơn)';
      }
      return 'Ngoại tuyến (Offline)';
    })();

    return `🤖 Tôi đã ghi nhận câu hỏi của bạn. Dưới đây là tóm tắt dữ liệu vận hành hiện tại của tài xế **${dName}** để bạn tham khảo:

• **Trạng thái**: ${statusText} tại Hex **${currentHexId}**.
• **Phân nhóm**: Nhóm đối chứng/thử nghiệm **${selectedDriver.cohort}**.
• **Đơn hàng đã hoàn thành**: **${selectedDriver.cumulative_orders} đơn** (Doanh thu: **${formatCurrency(selectedDriver.cumulative_revenue)}**).
• **Trạng thái đơn hàng hiện tại**: ${selectedDriver.active_order_id ? `Đang chạy đơn \`${selectedDriver.active_order_id}\`` : 'Đang chờ đơn hàng mới'}.

Để tôi phân tích sâu hơn, bạn vui lòng nhấn chọn một trong các nút câu hỏi gợi ý bên dưới hoặc nhập cụ thể các từ khóa như: *'nhận đơn'*, *'doanh thu'*, *'cung cầu'*, *'gợi ý'*...`;
  };

  const handleSend = (text: string) => {
    if (!text.trim() || isTyping) return;

    // Add user message
    const newMsg: Message = {
      role: 'user',
      content: text,
      timestamp: new Date(),
    };
    setMessages((prev) => [...prev, newMsg]);
    setInputVal('');
    setIsTyping(true);

    // Simulate LLM streaming delay
    setTimeout(() => {
      const fullResponse = getContextualResponse(text);
      setIsTyping(false);

      // Add assistant message
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: fullResponse,
          timestamp: new Date(),
        },
      ]);
    }, 1200);
  };

  return (
    <>
      {/* Floating Toggle Button */}
      <button
        type="button"
        onClick={() => setIsChatOpen(!isChatOpen)}
        className="fixed bottom-6 right-6 z-50 flex items-center gap-2.5 px-4.5 py-3 bg-gradient-to-r from-indigo-600 to-indigo-700 hover:from-indigo-700 hover:to-indigo-800 text-white rounded-full shadow-xl hover:shadow-indigo-500/20 transition-all duration-300 active:scale-95 cursor-pointer border border-indigo-500/30 font-medium text-xs tracking-wide group"
      >
        <div className="relative">
          <Bot className="w-4 h-4 text-white group-hover:animate-bounce" />
          <span className="absolute -top-1 -right-1 w-2 h-2 bg-emerald-500 rounded-full border border-indigo-600 animate-ping"></span>
          <span className="absolute -top-1 -right-1 w-2 h-2 bg-emerald-500 rounded-full border border-indigo-600"></span>
        </div>
        <span>AI Dispatch Advisor</span>
      </button>

      {/* Floating Chat Window */}
      {isChatOpen && (
        <Card className="fixed bottom-20 right-6 z-50 w-96 h-[550px] border border-border/75 bg-card/70 backdrop-blur-lg shadow-2xl rounded-2xl overflow-hidden transition-all duration-300 flex flex-col animate-in slide-in-from-bottom-5 duration-200">
          {/* Header */}
          <div className="flex items-center justify-between px-3.5 py-2.5 bg-gradient-to-r from-indigo-950/40 to-indigo-900/20 border-b border-border/70">
            <div className="flex items-center gap-2">
              <div className="relative">
                <Bot className="w-4 h-4 text-indigo-500 animate-pulse" />
                <span className="absolute -bottom-0.5 -right-0.5 w-1.5 h-1.5 bg-emerald-500 rounded-full border border-card"></span>
              </div>
              <div className="flex flex-col">
                <span className="text-xs font-semibold tracking-tight text-foreground flex items-center gap-1">
                  AI Dispatch Advisor
                  <Sparkles className="w-3 h-3 text-amber-500" />
                </span>
                <span className="text-[9px] text-muted-foreground">
                  Giải thích ghép đơn & định vị xe
                </span>
              </div>
            </div>
            <Button
              variant="ghost"
              size="icon"
              className="h-6 w-6 text-muted-foreground hover:text-foreground rounded-full hover:bg-muted/60"
              onClick={() => setIsChatOpen(false)}
            >
              <X className="w-3.5 h-3.5" />
            </Button>
          </div>

          <CardContent className="p-3 flex-grow flex flex-col min-h-0 space-y-3 bg-card/10">
            {/* DRIVER SELECTOR */}
            <div className="relative" ref={dropdownRef}>
              <div className="flex items-center justify-between text-xs text-muted-foreground mb-1.5">
                <span>Đối tượng tài xế phân tích:</span>
                {selectedDriver && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-4 px-1 text-[10px] text-rose-500 hover:text-rose-600 hover:bg-transparent"
                    onClick={() => setSelectedDriverId(null)}
                  >
                    <X className="w-3.5 h-3.5 mr-0.5" /> Bỏ chọn
                  </Button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setShowDriverDropdown(!showDriverDropdown)}
                className="w-full flex items-center justify-between px-3 py-2 border border-border bg-background/50 hover:bg-background/80 rounded-md text-xs transition-colors text-left"
              >
                {selectedDriver ? (
                  <div className="flex items-center gap-2">
                    {selectedDriver.vehicle_type === 'car' ? (
                      <Car className="w-3.5 h-3.5 text-indigo-400" />
                    ) : (
                      <Bike className="w-3.5 h-3.5 text-indigo-400" />
                    )}
                    <span className="font-semibold text-foreground">
                      {selectedDriver.name}
                    </span>
                    <span className="text-[10px] text-muted-foreground mr-1">
                      ({selectedDriver.driver_id})
                    </span>
                    {(() => {
                      const detailedStatus = (() => {
                        if (selectedDriver.status === 'OFFLINE')
                          return { label: 'Offline', color: 'bg-slate-500' };
                        if (selectedDriver.status === 'IN_TRIP') {
                          return {
                            label: 'Trong chuyến',
                            color: 'bg-blue-500 animate-pulse',
                          };
                        }
                        if (selectedDriver.status === 'ONLINE') {
                          if (selectedDriver.active_rec_hex_id) {
                            return {
                              label: 'Định vị',
                              color: 'bg-purple-500 animate-pulse',
                            };
                          }
                          const isTreatment =
                            !isABTestMode ||
                            selectedDriver.cohort === 'TREATMENT';
                          return isTreatment
                            ? { label: 'Recommend', color: 'bg-amber-500' }
                            : { label: 'Trực tuyến', color: 'bg-emerald-500' };
                        }
                        return { label: 'Offline', color: 'bg-slate-500' };
                      })();
                      return (
                        <span className="flex items-center gap-1 bg-muted/40 px-1.5 py-0.5 rounded border border-border/50 text-[9px] text-muted-foreground mr-1">
                          <span
                            className={`w-1 h-1 rounded-full ${detailedStatus.color}`}
                          ></span>
                          {detailedStatus.label}
                        </span>
                      );
                    })()}
                    <Badge
                      variant="outline"
                      className={`text-[9px] px-1 py-0 border-indigo-200 dark:border-indigo-950 font-normal ${
                        selectedDriver.cohort === 'TREATMENT'
                          ? 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400'
                          : 'bg-slate-500/10 text-slate-500'
                      }`}
                    >
                      {selectedDriver.cohort}
                    </Badge>
                  </div>
                ) : (
                  <span className="text-muted-foreground">
                    -- Chọn xe từ danh sách hoặc click trên bản đồ --
                  </span>
                )}
                <ChevronDown className="w-3.5 h-3.5 text-muted-foreground" />
              </button>

              {showDriverDropdown && (
                <div className="absolute z-20 w-full mt-1 max-h-48 overflow-y-auto border border-border bg-card/95 backdrop-blur-md rounded-md shadow-lg divide-y divide-border/50">
                  {drivers.map((d: SimDriver) => {
                    const detailedStatus = (() => {
                      if (d.status === 'OFFLINE')
                        return { label: 'Offline', color: 'bg-slate-500' };
                      if (d.status === 'IN_TRIP') {
                        return {
                          label: 'Trong chuyến',
                          color: 'bg-blue-500 animate-pulse',
                        };
                      }
                      if (d.status === 'ONLINE') {
                        if (d.active_rec_hex_id) {
                          return {
                            label: 'Định vị',
                            color: 'bg-purple-500 animate-pulse',
                          };
                        }
                        const isTreatment =
                          !isABTestMode || d.cohort === 'TREATMENT';
                        return isTreatment
                          ? { label: 'Recommend', color: 'bg-amber-500' }
                          : { label: 'Trực tuyến', color: 'bg-emerald-500' };
                      }
                      return { label: 'Offline', color: 'bg-slate-500' };
                    })();

                    return (
                      <button
                        key={d.driver_id}
                        type="button"
                        onClick={() => {
                          setSelectedDriverId(d.driver_id);
                          setShowDriverDropdown(false);
                        }}
                        className={`w-full flex items-center justify-between px-3 py-2 text-xs text-left hover:bg-accent/60 transition-colors ${
                          selectedDriverId === d.driver_id
                            ? 'bg-accent font-medium'
                            : ''
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          {d.vehicle_type === 'car' ? (
                            <Car className="w-3.5 h-3.5 text-muted-foreground" />
                          ) : (
                            <Bike className="w-3.5 h-3.5 text-muted-foreground" />
                          )}
                          <span>{d.name}</span>
                          <span className="text-[10px] text-muted-foreground">
                            ({d.driver_id})
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <div className="flex items-center gap-1 mr-1">
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${detailedStatus.color}`}
                            ></span>
                            <span className="text-[10px] text-muted-foreground">
                              {detailedStatus.label}
                            </span>
                          </div>
                          <span className="text-[10px] text-muted-foreground font-mono">
                            {d.cohort}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <Separator className="bg-border/60" />

            {/* CHAT INTERFACE */}
            {!selectedDriverId ? (
              <div className="flex-1 flex flex-col items-center justify-center py-6 px-4 text-center space-y-2 border border-dashed border-border/80 rounded-lg bg-card/25">
                <Bot className="w-8 h-8 text-muted-foreground/60 animate-bounce" />
                <p className="text-xs font-semibold text-foreground">
                  Chưa chọn xe mục tiêu
                </p>
                <p className="text-[10px] text-muted-foreground leading-relaxed max-w-[240px]">
                  Hãy click vào một marker xe tròn trên bản đồ hoặc chọn xe từ
                  dropdown ở trên để AI phân tích chi tiết.
                </p>
              </div>
            ) : (
              <div className="flex-1 flex flex-col min-h-0 space-y-3">
                {/* CHAT SCROLL AREA */}
                <div className="flex-1 overflow-y-auto border border-border/60 rounded-lg p-2.5 space-y-3 bg-background/25 flex flex-col scrollbar-thin min-h-0">
                  {messages.map((msg, idx) => (
                    <div
                      key={idx}
                      className={`flex flex-col max-w-[90%] ${
                        msg.role === 'user'
                          ? 'self-end items-end'
                          : 'self-start items-start'
                      }`}
                    >
                      <div className="flex items-center gap-1 text-[9px] text-muted-foreground mb-0.5 px-1">
                        {msg.role === 'user' ? (
                          <>
                            <span>Bạn</span>
                            <User className="w-2.5 h-2.5" />
                          </>
                        ) : (
                          <>
                            <Bot className="w-2.5 h-2.5 text-indigo-400" />
                            <span>AI Advisor</span>
                          </>
                        )}
                      </div>
                      <div
                        className={`p-2.5 rounded-2xl text-xs leading-relaxed shadow-sm ${
                          msg.role === 'user'
                            ? 'bg-indigo-600 text-white rounded-tr-none'
                            : 'bg-muted/40 text-foreground border border-border/30 rounded-tl-none'
                        }`}
                      >
                        {msg.role === 'user'
                          ? msg.content
                          : renderMessageContent(msg.content)}
                      </div>
                    </div>
                  ))}

                  {isTyping && (
                    <div className="flex flex-col max-w-[90%] self-start items-start">
                      <div className="flex items-center gap-1 text-[9px] text-muted-foreground mb-0.5 px-1">
                        <Bot className="w-2.5 h-2.5 text-indigo-400" />
                        <span>AI Advisor đang phân tích...</span>
                      </div>
                      <div className="p-2.5 rounded-2xl rounded-tl-none bg-muted/40 border border-border/30 flex items-center gap-1">
                        <Loader2 className="w-3.5 h-3.5 text-indigo-500 animate-spin" />
                        <span className="text-xs text-muted-foreground">
                          Đang xử lý dữ liệu...
                        </span>
                      </div>
                    </div>
                  )}
                  <div ref={chatEndRef} />
                </div>

                {/* PRESET CHIPS */}
                <div className="flex flex-wrap gap-1">
                  {PRESET_QUESTIONS.map((q, idx) => (
                    <button
                      key={idx}
                      type="button"
                      disabled={isTyping}
                      onClick={() => handleSend(q)}
                      className="px-2 py-1 text-[10px] bg-secondary/60 hover:bg-secondary/90 border border-border/80 rounded-full font-medium transition-all text-muted-foreground hover:text-foreground active:scale-95 disabled:opacity-50 disabled:pointer-events-none"
                    >
                      {q}
                    </button>
                  ))}
                </div>

                {/* INPUT BOX */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleSend(inputVal);
                  }}
                  className="flex items-center gap-1.5"
                >
                  <Input
                    value={inputVal}
                    onChange={(e) => setInputVal(e.target.value)}
                    placeholder="Nhập câu hỏi của bạn (ví dụ: tại sao xe chưa có đơn?)..."
                    disabled={isTyping}
                    className="h-8 text-xs bg-background/40 border-border/80 focus-visible:ring-indigo-500"
                  />
                  <Button
                    type="submit"
                    size="icon"
                    className="h-8 w-8 bg-indigo-600 hover:bg-indigo-700 text-white shrink-0"
                    disabled={!inputVal.trim() || isTyping}
                  >
                    <Send className="w-3.5 h-3.5" />
                  </Button>
                </form>
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </>
  );
}
