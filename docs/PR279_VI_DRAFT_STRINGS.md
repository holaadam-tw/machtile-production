# 越文草稿字串清單（PR #279，供越籍同仁確認）

請確認越文是否通順、現場用語是否正確；有要改的直接在 PR 留言寫 key 與建議越文。

## A. i18n.js（新增或修改，共 117 筆）

| key | 中文 | 越文草稿 |
|---|---|---|
| station_cmd_legacy_status | 舊 MES 目前的狀況（僅供參考） | Tình trạng MES cũ hiện tại (chỉ để tham khảo) |
| batch_guard_not_enabled | 此機台還沒有開放智慧報工。 | Máy này chưa được mở báo công thông minh. |
| pool_note | 生管放進池子、還沒派機台的工序，依緊急程度 → 交期 → 系統預計開始時間排序；空閒、在可做清單、並已開放接單的機台才能接單。 | Các công đoạn do điều độ đưa vào danh sách nhưng chưa giao máy được sắp theo mức khẩn cấp → hạn giao → thời gian bắt đầu dự kiến của hệ thống; chỉ máy đang rảnh, đủ điều kiện và đã được mở nhận việc mới có thể nhận việc. |
| station_report_preview_guard_incomplete | 預覽資料不完整；已擋下，沒有送出，請重新預覽。 | Dữ liệu xem trước không đầy đủ; đã chặn, chưa gửi. Hãy xem trước lại. |
| station_report_soft_preview_incomplete | 預覽資料不完整；已擋下，沒有送出，請重新預覽。 | Dữ liệu xem trước không đầy đủ; đã chặn, chưa gửi. Hãy xem trước lại. |
| op_daily_label | 機台目前加工數量（填機台螢幕上的總數） | Số lượng máy đang gia công (nhập TỔNG số hiển thị trên màn hình máy) |
| wall_t001 | 總機台 | Tổng số máy |
| wall_t002 | 加工中 | Đang gia công |
| wall_t003 | 空閒 | Nhàn rỗi |
| wall_t004 | 暫停 | Tạm dừng |
| wall_t005 | 維修／停用 | Bảo trì / ngừng dùng |
| wall_t006 | 今日未開工 | Hôm nay chưa bắt đầu |
| wall_t007 | 今日未報工 | Hôm nay chưa báo công |
| wall_t008 | 未收工（可能加班） | Chưa kết thúc (có thể tăng ca) |
| wall_t009 | 有工單、今天沒開工 | Có lệnh nhưng hôm nay chưa bắt đầu |
| wall_t010 | 08:30 起計算 | Tính từ 08:30 |
| wall_t011 | 缺中午或收工報工 | Thiếu báo công buổi trưa hoặc kết thúc |
| wall_t012 | 缺中午報工 | Thiếu báo công buổi trưa |
| wall_t013 | 13:00 起計算 | Tính từ 13:00 |
| wall_t014 | 17:15–20:45 還沒收工 | 17:15–20:45 chưa kết thúc |
| wall_t015 | 只在 17:15–20:45 計算 | Chỉ tính trong 17:15–20:45 |
| wall_t016 | 讀不到今日報工 | Không đọc được báo công hôm nay |
| wall_t017 | 篩選中・再點一次恢復 | Đang lọc · bấm lần nữa để bỏ lọc |
| wall_t018 | 全部狀態 | Tất cả trạng thái |
| wall_t019 | 可能延誤 | Có thể trễ |
| wall_t020 | 已延誤 | Đã trễ |
| wall_t021 | 異常 | Bất thường |
| wall_t022 | 待品檢 | Chờ kiểm |
| wall_t023 | 今日到期 | Đến hạn hôm nay |
| wall_t024 | 未排機 | Chưa xếp máy |
| wall_t025 | 未回報 | Chưa báo cáo |
| wall_t026 | 正常 | Bình thường |
| wall_t027 | 維修 | Bảo trì |
| wall_t028 | 停用 | Ngừng dùng |
| wall_t029 | 全部 | Tất cả |
| wall_t030 | 車床課 | Tổ máy tiện |
| wall_t031 | 銑床課 | Tổ máy phay |
| wall_t032 | 未設定課別 | Chưa đặt tổ |
| wall_t033 | 全部銑床 | Tất cả máy phay |
| wall_t034 | 單盤單工件 | Một pallet một chi tiết |
| wall_t035 | 多盤多工件 | Nhiều pallet nhiều chi tiết |
| wall_t036 | 車床 | Máy tiện |
| wall_t037 | 銑床 | Máy phay |
| wall_t038 | 五軸 | 5 trục |
| wall_t039 | 鋸料 | Cưa phôi |
| wall_t040 | 機台 | Máy |
| wall_t041 | 臥式加工中心 | Trung tâm gia công ngang |
| wall_t042 | 車床報工（A01–A05） | Báo công máy tiện (A01–A05) |
| wall_t043 | 銑床報工（B03–B06） | Báo công máy phay (B03–B06) |
| wall_t044 | 監控 | Giám sát |
| wall_t045 | 排程 | Lịch sản xuất |
| wall_t046 | 待處理 | Cần xử lý |
| wall_t047 | 分析 | Phân tích |
| wall_t048 | 報工 | Báo công |
| wall_t049 | 估價 | Báo giá |
| wall_t050 | 更多 | Thêm |
| wall_t051 | 估時／估價 | Ước thời gian / báo giá |
| wall_t052 | G-code 與 3D | G-code và 3D |
| wall_t053 | 工單 | Lệnh sản xuất |
| wall_t054 | 建立與維護 | Tạo và bảo trì |
| wall_t055 | 品檢 | Kiểm tra chất lượng |
| wall_t056 | 待檢與判定 | Chờ kiểm và phán định |
| wall_t057 | 管理 | Quản lý |
| wall_t058 | 更多設定 | Cài đặt khác |
| wall_t059 | 未指定客戶 | Chưa chỉ định khách hàng |
| wall_t060 | 製程路線尚未驗證 | Lộ trình công đoạn chưa được xác minh |
| wall_t061 | 待上傳 | Chờ tải lên |
| wall_t062 | 同上版 | Giống bản trước |
| wall_t063 | 已上傳 | Đã tải lên |
| wall_t064 | 機台加工時間 | Thời gian gia công máy |
| wall_t065 | 未填 | Chưa điền |
| wall_t066 | 點這裡填 | Bấm vào đây để điền |
| wall_t067 | 點這裡修改 | Bấm vào đây để sửa |
| wall_t068 | 基準差異 | Chênh lệch chuẩn |
| wall_t069 | 還沒有比較 | Chưa có so sánh |
| wall_t070 | 以前填不到 2 次 | Trước đây điền chưa đủ 2 lần |
| wall_t071 | 和以前一樣 | Giống trước đây |
| wall_t072 | 今日 | Hôm nay |
| wall_t073 | 今日尚未開工 | Hôm nay chưa bắt đầu |
| wall_t074 | 含舊 MES | Gồm MES cũ |
| wall_t075 | 每日達成 | Đạt hằng ngày |
| wall_t076 | 每日估算 | Ước tính hằng ngày |
| wall_t077 | 尚未回報 | Chưa báo cáo |
| wall_p01 | 已上傳 {{v}} | Đã tải lên {{v}} |
| wall_p02 | ⚠ 慢 {{n}}% | ⚠ Chậm {{n}}% |
| wall_p03 | 慢 {{n}}% | Chậm {{n}}% |
| wall_p04 | 快 {{n}}% | Nhanh {{n}}% |
| wall_p05 | 以前 {{v}}／件 | Trước đây {{v}}/sản phẩm |
| wall_p06 | 逾期 +{{n}} | Trễ +{{n}} |
| wall_p07 | 今日已完工 {{t}} | Hôm nay đã hoàn tất {{t}} |
| wall_p08 | 今日已開工 {{t}}・{{name}} | Hôm nay đã bắt đầu {{t}} · {{name}} |
| wall_p09 | 今日已開工 {{t}} | Hôm nay đã bắt đầu {{t}} |
| wall_p10 | 含舊 MES・待回寫 {{n}} | Gồm MES cũ · chờ ghi lại {{n}} |
| wall_x_fab | + 回報 | + Báo cáo |
| wall_x_ai | AI 客服 | AI hỗ trợ |
| wall_x_tab_schedule | 排程 | Lịch |
| wall_x_nodata | 舊 MES 尚無資料 | MES cũ chưa có dữ liệu |
| simple_report_preview_offline | 沒有網路，這筆還沒報進去，請再按一次。 | Không có mạng, lần báo này chưa được ghi nhận; hãy bấm lại một lần nữa. |
| op_notify_planner_suffix | 請通知生管。 | Hãy báo bộ phận kế hoạch. |
| offline_banner | 網路斷線，畫面資料可能不是最新 | Mất kết nối mạng, dữ liệu trên màn hình có thể không phải mới nhất. |
| station_cmd_daily_tip | 這格只記錄，不會報工。機台上已加工、但上面「舊 MES 已報」較少的差額，請開工後按「報工」填機台顯示的這張單總數。 | Ô này chỉ ghi nhận, không báo cáo sản lượng. Nếu máy đã gia công nhiều hơn số "MES cũ đã báo", hãy bấm "Báo cáo" sau khi bắt đầu và nhập TỔNG số hiển thị trên máy. |
| op_unit_piece | 件 | sản phẩm |
| op_sr_verdict_ok | 數量可以送出，按送出才會記錄。 | Số lượng có thể gửi; bấm gửi thì mới được ghi nhận. |
| op_sr_verdict_no | 這個數量目前不能送出；尚未記錄。 | Số lượng này hiện chưa gửi được; chưa được ghi nhận. |
| op_sr_title_ok | 預覽完成・尚未報工 | Đã xem trước · chưa báo công |
| op_sr_title_soft | 預覽需要明確確認 | Bản xem trước cần bạn xác nhận rõ |
| op_sr_title_blocked | 預覽被擋下 | Bản xem trước bị chặn |
| op_sr_title_invalid | 預覽資料不完整 | Dữ liệu xem trước không đầy đủ |
| op_sr_msg_invalid | 預覽資料不完整，無法確認數量能不能送；已擋下，沒有送出，請重新預覽。 | Dữ liệu xem trước không đầy đủ, không xác nhận được số lượng có gửi được không; đã chặn, chưa gửi. Hãy xem trước lại. |
| op_sr_cond | 報工條件需確認 | Cần xác nhận điều kiện báo công |
| op_sr_title_rejected | 預覽未通過 | Xem trước không đạt |
| op_sr_title_expired | 預覽已過期 | Bản xem trước đã hết hạn |
| op_sr_msg_reopen | 請重新預覽後再送。 | Hãy xem trước lại rồi gửi. |
| op_cmd_legacy_none | 最近一次同步裡，這一道還沒有舊 MES 報工數字 | Trong lần đồng bộ gần nhất, công đoạn này chưa có số báo công của MES cũ |
| op_cmd_legacy_bridge | 開工中／停工中的狀態還沒有同步過來；按確認後工廠會再核對一次 | Trạng thái đang chạy / đang dừng chưa được đồng bộ về; sau khi bạn bấm xác nhận, nhà máy sẽ đối chiếu lại một lần |
| op_cmd_legacy_step | {{stamp}}顯示：舊 MES 這台掛的是這張單的第 {{step}} 道；按確認後工廠會再核對一次 | {{stamp}} hiển thị: MES cũ gắn máy này với công đoạn {{step}} của lệnh này; sau khi bạn bấm xác nhận, nhà máy sẽ đối chiếu lại một lần |
| op_cmd_stamp | 最近一次同步（{{at}}） | Lần đồng bộ gần nhất ({{at}}) |

## B. locales/vi.json（修改，共 5 筆）

| key | 中文 | 越文草稿 |
|---|---|---|
| station_report_preview_guard_incomplete | 預覽資料不完整；已擋下，沒有送出，請重新預覽。 | Dữ liệu xem trước không đầy đủ; đã chặn, chưa gửi. Hãy xem trước lại. |
| station_report_soft_preview_incomplete | 預覽資料不完整；已擋下，沒有送出，請重新預覽。 | Dữ liệu xem trước không đầy đủ; đã chặn, chưa gửi. Hãy xem trước lại. |
| pool_note | 生管放進池子、還沒派機台的工序，依緊急程度 → 交期 → 系統預計開始時間排序；空閒、在可做清單、並已開放接單的機台才能接單。 | Các công đoạn do điều độ đưa vào danh sách nhưng chưa giao máy được sắp theo mức khẩn cấp → hạn giao → thời gian bắt đầu dự kiến của hệ thống; chỉ máy đang rảnh, đủ điều kiện và đã được mở nhận việc mới có thể nhận việc. |
| station_cmd_legacy_status | 舊 MES 目前的狀況（僅供參考） | Tình trạng MES cũ hiện tại (chỉ để tham khảo) |
| batch_guard_not_enabled | 此機台還沒有開放智慧報工。 | Máy này chưa được mở báo công thông minh. |
