import {
	AlertCircle,
	Award,
	BookOpen,
	Clock,
	FileSpreadsheet,
	History,
	KeyRound,
	Lock,
	Plus,
	RotateCcw,
	UserCheck,
	UserMinus,
	UserPlus,
	Users,
} from "lucide-react";
import type { AdminAccount } from "../../../lib/api/admin";
import { formatVietnamDate as formatClassroomDate } from "../../../lib/date/format";
import { getDisplayInitial } from "./classroomForm";

export type StudentRow = {
	membership: {
		studentId: string;
		classroomId: string;
		joinedAt: string;
		leftAt: string | null;
	};
	student: AdminAccount;
};

export type ClassroomSubjectRow = {
	id: string;
	classroomId: string;
	subjectId: string;
	teacherId: string | null;
};

export type SubjectOption = { id: string; name: string };

export function ClassroomSubjectTable({
	classroomSubjectList,
	getSubject,
	getTeacher,
	isArchived,
	onAssignTeacher,
}: {
	classroomSubjectList: ClassroomSubjectRow[];
	getSubject: (id: string) => SubjectOption | undefined;
	getTeacher: (id: string | null) => AdminAccount | undefined;
	isArchived: boolean;
	onAssignTeacher: (subject: ClassroomSubjectRow) => void;
}) {
	return (
		<div className="cls-card-wrapper cls-tab-content" role="tabpanel">
			<table className="cls-table">
				<thead>
					<tr>
						<th className="cls-col-index">STT</th>
						<th>Môn học</th>
						<th>Giáo viên phụ trách</th>
						<th>Chuyên môn / Bằng cấp</th>
						<th className="cls-col-status">Trạng thái</th>
						<th className="cls-col-actions">Thao tác</th>
					</tr>
				</thead>
				<tbody>
					{classroomSubjectList.map((item, idx) => {
						const sub = getSubject(item.subjectId);
						const teacher = getTeacher(item.teacherId);
						const hasTeacher = Boolean(teacher);

						return (
							<tr
								key={item.id}
								className={!hasTeacher ? "cls-row-unassigned" : undefined}
							>
								<td data-label="STT" className="cls-col-index cls-index-cell">
									{idx + 1}
								</td>

								<td data-label="Môn học">
									<div className="cls-subject-name-cell">
										<BookOpen size={17} className="cls-sub-icon" aria-hidden="true" />
										<div>
											<strong>{sub?.name ?? item.subjectId}</strong>
										</div>
									</div>
								</td>

								<td data-label="Giáo viên phụ trách">
									{teacher ? (
										<div className="cls-teacher-cell">
											<div className="cls-teacher-avatar" aria-hidden="true">
												{getDisplayInitial(teacher.fullName)}
											</div>
											<div>
												<div className="cls-teacher-name">
													{teacher.fullName}
												</div>
												<div className="cls-teacher-contact">
													{teacher.contact}
												</div>
											</div>
										</div>
									) : (
										<span className="cls-empty-teacher-text">
											Chưa phân công giáo viên bộ môn
										</span>
									)}
								</td>

								<td data-label="Chuyên môn / Bằng cấp">
									{teacher?.qualification ? (
										<span className="cls-qual-badge">
											<Award size={14} aria-hidden="true" /> {teacher.qualification}
										</span>
									) : (
										<span className="cls-empty-dash">—</span>
									)}
								</td>

								<td data-label="Trạng thái" className="cls-col-status">
									{hasTeacher ? (
										<span className="cls-status-pill cls-pill-assigned">
											<UserCheck size={13} aria-hidden="true" /> Đã phân công
										</span>
									) : (
										<span className="cls-status-pill cls-pill-unassigned">
											<AlertCircle size={13} aria-hidden="true" /> Chưa phân công
										</span>
									)}
								</td>

								<td data-label="Thao tác" className="cls-col-actions">
									<button
										type="button"
										className={
											hasTeacher ? "cls-btn-edit-assign" : "cls-btn-assign"
										}
										onClick={() => onAssignTeacher(item)}
										disabled={isArchived}
										title={
											isArchived
												? "Lớp đã lưu trữ, không thể đổi giáo viên"
												: hasTeacher
													? "Đổi giáo viên phụ trách"
													: "Phân công giáo viên bộ môn"
										}
									>
										{hasTeacher ? (
											<>
												<RotateCcw size={14} aria-hidden="true" /> Đổi giáo viên
											</>
										) : (
											<>
												<UserPlus size={14} aria-hidden="true" /> Phân công GV
											</>
										)}
									</button>
								</td>
							</tr>
						);
					})}
				</tbody>
			</table>
		</div>
	);
}

export function ClassroomStudentsTable({
	studentSubTab,
	onSubTabChange,
	currentActiveStudents,
	pastStudents,
	isArchived,
	onImport,
	onAdd,
	onTransfer,
	onRemove,
}: {
	studentSubTab: "ACTIVE" | "HISTORY";
	onSubTabChange: (tab: "ACTIVE" | "HISTORY") => void;
	currentActiveStudents: StudentRow[];
	pastStudents: StudentRow[];
	isArchived: boolean;
	onImport: () => void;
	onAdd: () => void;
	onTransfer: (student: AdminAccount) => void;
	onRemove: (student: AdminAccount) => void;
}) {
	return (
		<div className="cls-card-wrapper cls-tab-content" role="tabpanel">
			<div className="cls-subtabs-toolbar">
				<div className="cls-subtabs" role="tablist" aria-label="Phân loại danh sách học sinh">
					<button
						type="button"
						role="tab"
						aria-selected={studentSubTab === "ACTIVE"}
						className={`cls-subtab-btn ${studentSubTab === "ACTIVE" ? "is-active" : ""}`}
						onClick={() => onSubTabChange("ACTIVE")}
					>
						<Users size={15} aria-hidden="true" />
						<span>Học sinh hiện tại ({currentActiveStudents.length})</span>
					</button>
					<button
						type="button"
						role="tab"
						aria-selected={studentSubTab === "HISTORY"}
						className={`cls-subtab-btn ${studentSubTab === "HISTORY" ? "is-active" : ""}`}
						onClick={() => onSubTabChange("HISTORY")}
					>
						<History size={15} aria-hidden="true" />
						<span>Lịch sử phân lớp ({pastStudents.length})</span>
					</button>
				</div>

				{/* Action buttons */}
				<div className="cls-student-actions">
					<button
						type="button"
						className="cls-btn-action-outline"
						onClick={() => onImport()}
						disabled={isArchived}
						title={
							isArchived
								? "Lớp đã lưu trữ, không thể thêm học sinh"
								: "Nhập danh sách học sinh từ file Excel (.xlsx)"
						}
					>
						<FileSpreadsheet size={15} aria-hidden="true" /> Nhập từ Excel
					</button>
					<button
						type="button"
						className="cls-btn-create cls-btn-compact"
						onClick={() => onAdd()}
						disabled={isArchived}
						title={
							isArchived
								? "Lớp đã lưu trữ, không thể thêm học sinh"
								: "Thêm từng học sinh thủ công"
						}
					>
						<Plus size={15} aria-hidden="true" /> Thêm học sinh thủ công
					</button>
				</div>
			</div>

			<div className={`cls-roster-context-note ${studentSubTab === "HISTORY" ? "is-history" : ""}`}>
				{studentSubTab === "ACTIVE" ? (
					<p>
						<strong>Học sinh hiện tại:</strong> danh sách học sinh đang theo học tại lớp
						này (mỗi học sinh chỉ thuộc tối đa một lớp hiện tại).
					</p>
				) : (
					<p>
						<strong>Lịch sử phân lớp:</strong> ghi nhận các học sinh từng học tại lớp này và
						đã chuyển lớp hoặc chuyển ra — dữ liệu được lưu làm lịch sử.
					</p>
				)}
			</div>

			{/* Sub-tab 1: Học sinh hiện tại */}
			{studentSubTab === "ACTIVE" && (
				<div>
					{currentActiveStudents.length === 0 ? (
						<div className="cls-empty-box">
							<Users size={36} className="cls-empty-icon" aria-hidden="true" />
							<h4>Lớp chưa có học sinh nào</h4>
							<p>
								Hãy nhấn “Nhập từ Excel” hoặc “Thêm học sinh thủ công” để bắt đầu xếp
								danh sách lớp.
							</p>
							{!isArchived && (
								<div className="cls-empty-actions">
									<button
										type="button"
										className="cls-btn-action-outline"
										onClick={() => onImport()}
									>
										<FileSpreadsheet size={15} aria-hidden="true" /> Nhập từ Excel
									</button>
									<button
										type="button"
										className="cls-btn-create cls-btn-compact"
										onClick={() => onAdd()}
									>
										<Plus size={15} aria-hidden="true" /> Thêm thủ công
									</button>
								</div>
							)}
						</div>
					) : (
						<table className="cls-table">
							<thead>
								<tr>
									<th className="cls-col-index">#</th>
									<th>Họ và tên</th>
									<th>Tên đăng nhập</th>
									<th>Liên hệ</th>
									<th>Trạng thái mật khẩu</th>
									<th>Ngày vào lớp</th>
									<th className="cls-col-actions">Thao tác</th>
								</tr>
							</thead>
							<tbody>
								{currentActiveStudents.map(({ membership, student }, idx) => (
									<tr key={student.id}>
										<td data-label="STT" className="cls-col-index cls-index-cell">
											{idx + 1}
										</td>
										<td data-label="Họ và tên">
											<div className="cls-student-name-cell">
												<div className="cls-student-avatar" aria-hidden="true">
													{getDisplayInitial(student.fullName)}
												</div>
												<div>
													<strong>{student.fullName}</strong>
												</div>
											</div>
										</td>
										<td data-label="Tên đăng nhập">
											<code className="cls-username-pill">
												@{student.username}
											</code>
										</td>
										<td data-label="Liên hệ">
											<span className="cls-contact-text">
												{student.contact}
											</span>
										</td>
										<td data-label="Trạng thái mật khẩu">
											{student.passwordChangedAt ? (
												<span className="cls-status-pill cls-pill-pwd-changed">
													<KeyRound size={13} aria-hidden="true" /> Đã đổi mật khẩu
												</span>
											) : (
												<span className="cls-status-pill cls-pill-pwd-init">
													<Lock size={13} aria-hidden="true" /> Mật khẩu ban đầu
												</span>
											)}
										</td>
										<td data-label="Ngày vào lớp">
											<span className="cls-date-text">
												{formatClassroomDate(membership.joinedAt)}
											</span>
										</td>
										<td data-label="Thao tác" className="cls-col-actions">
											<div className="cls-row-action-pair">
												<button
													type="button"
													className="cls-btn-action-outline"
													onClick={() => onTransfer(student)}
													disabled={isArchived}
													title={
														isArchived
															? "Lớp đã lưu trữ"
															: "Chuyển học sinh sang lớp đang hoạt động khác"
													}
												>
													<UserCheck size={14} aria-hidden="true" /> Chuyển lớp
												</button>
												<button
													type="button"
													className="cls-btn-remove-student"
													onClick={() => onRemove(student)}
													disabled={isArchived}
													title={
														isArchived
															? "Lớp đã lưu trữ"
															: "Chuyển học sinh ra khỏi lớp"
													}
												>
													<UserMinus size={14} aria-hidden="true" /> Chuyển ra
												</button>
											</div>
										</td>
									</tr>
								))}
							</tbody>
						</table>
					)}
				</div>
			)}

			{/* Sub-tab 2: Lịch sử phân lớp */}
			{studentSubTab === "HISTORY" && (
				<div>
					{pastStudents.length === 0 ? (
						<div className="cls-empty-box">
							<History size={36} className="cls-empty-icon" aria-hidden="true" />
							<h4>Chưa có học sinh nào từng rời lớp</h4>
							<p>
								Lịch sử ghi nhận học sinh đã chuyển lớp hoặc kết thúc khóa học
								sẽ hiển thị tại đây.
							</p>
						</div>
					) : (
						<table className="cls-table">
							<thead>
								<tr>
									<th className="cls-col-index">#</th>
									<th>Họ và tên</th>
									<th>Tên đăng nhập</th>
									<th>Liên hệ</th>
									<th>Ngày vào lớp</th>
									<th>Ngày rời lớp</th>
									<th>Thời gian tham gia</th>
								</tr>
							</thead>
							<tbody>
								{pastStudents.map(({ membership, student }, idx) => (
									<tr key={`${student.id}-${membership.joinedAt}`}>
										<td data-label="STT" className="cls-col-index cls-index-cell">
											{idx + 1}
										</td>
										<td data-label="Họ và tên">
											<div className="cls-student-name-cell">
												<div
													className="cls-student-avatar is-history"
													aria-hidden="true"
												>
													{getDisplayInitial(student.fullName)}
												</div>
												<div>
													<strong>{student.fullName}</strong>
													<small>Đã rời lớp</small>
												</div>
											</div>
										</td>
										<td data-label="Tên đăng nhập">
											<code className="cls-username-pill">
												@{student.username}
											</code>
										</td>
										<td data-label="Liên hệ">
											<span className="cls-contact-text">
												{student.contact}
											</span>
										</td>
										<td data-label="Ngày vào lớp">
											<span className="cls-date-text">
												{formatClassroomDate(membership.joinedAt)}
											</span>
										</td>
										<td data-label="Ngày rời lớp">
											<span className="cls-date-text is-left">
												{formatClassroomDate(membership.leftAt)}
											</span>
										</td>
										<td data-label="Thời gian tham gia">
											<span className="cls-duration-badge">
												<Clock size={13} aria-hidden="true" />{" "}
												{formatClassroomDate(membership.joinedAt)} →{" "}
												{formatClassroomDate(membership.leftAt)}
											</span>
										</td>
									</tr>
								))}
							</tbody>
						</table>
					)}
				</div>
			)}
		</div>
	);
}
