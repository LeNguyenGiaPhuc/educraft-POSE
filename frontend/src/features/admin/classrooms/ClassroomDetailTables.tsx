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
		<div className="cls-card-wrapper cls-tab-content">
			<table className="cls-table">
				<thead>
					<tr>
						<th style={{ width: "60px", textAlign: "center" }}>STT</th>
						<th style={{ width: "220px" }}>Môn học</th>
						<th>Giáo viên phụ trách</th>
						<th style={{ width: "200px" }}>Chuyên môn / Bằng cấp</th>
						<th style={{ width: "160px", textAlign: "center" }}>Trạng thái</th>
						<th style={{ width: "180px", textAlign: "right" }}>Thao tác</th>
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
								className={!hasTeacher ? "cls-row-unassigned" : ""}
							>
								<td
									style={{
										textAlign: "center",
										fontWeight: 600,
										color: "#688272",
									}}
								>
									{idx + 1}
								</td>

								{/* Môn học */}
								<td>
									<div className="cls-subject-name-cell">
										<BookOpen size={17} className="cls-sub-icon" />
										<div>
											<strong>{sub?.name ?? item.subjectId}</strong>
										</div>
									</div>
								</td>

								{/* Giáo viên */}
								<td>
									{teacher ? (
										<div className="cls-teacher-cell">
											<div className="cls-teacher-avatar">
												{teacher.fullName.slice(-1)}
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

								{/* Chuyên môn / Bằng cấp */}
								<td>
									{teacher?.qualification ? (
										<span className="cls-qual-badge">
											<Award size={13} /> {teacher.qualification}
										</span>
									) : (
										<span style={{ color: "#8d9f92", fontSize: "12px" }}>
											—
										</span>
									)}
								</td>

								{/* Trạng thái phân công */}
								<td style={{ textAlign: "center" }}>
									{hasTeacher ? (
										<span className="cls-status-pill cls-pill-assigned">
											<UserCheck size={12} /> Đã phân công
										</span>
									) : (
										<span className="cls-status-pill cls-pill-unassigned">
											<AlertCircle size={12} /> Chưa phân công
										</span>
									)}
								</td>

								{/* Thao tác */}
								<td style={{ textAlign: "right" }}>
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
												<RotateCcw size={13} /> Đổi giáo viên
											</>
										) : (
											<>
												<UserPlus size={13} /> Phân công GV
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
		<div className="cls-card-wrapper cls-tab-content">
			<div className="cls-subtabs-toolbar">
				<div className="cls-subtabs">
					<button
						type="button"
						className={`cls-subtab-btn ${studentSubTab === "ACTIVE" ? "is-active" : ""}`}
						onClick={() => onSubTabChange("ACTIVE")}
					>
						<Users size={15} /> Học sinh hiện tại (
						{currentActiveStudents.length})
					</button>
					<button
						type="button"
						className={`cls-subtab-btn ${studentSubTab === "HISTORY" ? "is-active" : ""}`}
						onClick={() => onSubTabChange("HISTORY")}
					>
						<History size={15} /> Lịch sử phân lớp ({pastStudents.length})
					</button>
				</div>

				{/* Action buttons (only in Active students view and not archived) */}
				<div className="cls-student-actions">
					<button
						type="button"
						className="cls-btn-action-outline"
						onClick={() => onImport()}
						disabled={isArchived}
						title={
							isArchived
								? "Lớp đã lưu trữ, không thể thêm học sinh"
								: "Nhập danh sách học sinh từ file Excel/CSV"
						}
					>
						<FileSpreadsheet size={15} /> Nhập từ Excel
					</button>
					<button
						type="button"
						className="cls-btn-create"
						style={{ minHeight: "36px", padding: "0 14px" }}
						onClick={() => onAdd()}
						disabled={isArchived}
						title={
							isArchived
								? "Lớp đã lưu trữ, không thể thêm học sinh"
								: "Thêm từng học sinh thủ công"
						}
					>
						<Plus size={15} /> Thêm học sinh thủ công
					</button>
				</div>
			</div>

			{/* Sub-tab 1: Học sinh hiện tại */}
			{studentSubTab === "ACTIVE" && (
				<div>
					{currentActiveStudents.length === 0 ? (
						<div className="cls-empty-box">
							<Users size={36} className="cls-empty-icon" />
							<h4>Lớp chưa có học sinh nào</h4>
							<p>
								Hãy nhấn "Nhập từ Excel" hoặc "Thêm học sinh thủ công" để bắt
								đầu xếp danh sách lớp.
							</p>
							{!isArchived && (
								<div
									style={{
										display: "flex",
										gap: 10,
										justifyContent: "center",
										marginTop: 12,
									}}
								>
									<button
										type="button"
										className="cls-btn-action-outline"
										onClick={() => onImport()}
									>
										<FileSpreadsheet size={14} /> Nhập từ Excel
									</button>
									<button
										type="button"
										className="cls-btn-create"
										style={{ minHeight: "36px", padding: "0 14px" }}
										onClick={() => onAdd()}
									>
										<Plus size={14} /> Thêm thủ công
									</button>
								</div>
							)}
						</div>
					) : (
						<table className="cls-table">
							<thead>
								<tr>
									<th style={{ width: "50px", textAlign: "center" }}>#</th>
									<th style={{ width: "220px" }}>Họ và tên</th>
									<th style={{ width: "170px" }}>Tên đăng nhập</th>
									<th style={{ width: "220px" }}>Liên hệ</th>
									<th style={{ width: "180px" }}>Trạng thái mật khẩu</th>
									<th style={{ width: "130px" }}>Ngày vào lớp</th>
									<th style={{ width: "210px", textAlign: "right" }}>
										Thao tác
									</th>
								</tr>
							</thead>
							<tbody>
								{currentActiveStudents.map(({ membership, student }, idx) => (
									<tr key={student.id}>
										<td
											style={{
												textAlign: "center",
												fontWeight: 600,
												color: "#688272",
											}}
										>
											{idx + 1}
										</td>
										<td>
											<div className="cls-student-name-cell">
												<div className="cls-student-avatar">
													{student.fullName.slice(-1)}
												</div>
												<div>
													<strong>{student.fullName}</strong>
												</div>
											</div>
										</td>
										<td>
											<code className="cls-username-pill">
												@{student.username}
											</code>
										</td>
										<td>
											<span className="cls-contact-text">
												{student.contact}
											</span>
										</td>
										<td>
											{student.passwordChangedAt ? (
												<span className="cls-status-pill cls-pill-pwd-changed">
													<KeyRound size={12} /> Đã đổi mật khẩu
												</span>
											) : (
												<span className="cls-status-pill cls-pill-pwd-init">
													<Lock size={12} /> Mật khẩu ban đầu
												</span>
											)}
										</td>
										<td>
											<span className="cls-date-text">
												{formatClassroomDate(membership.joinedAt)}
											</span>
										</td>
										<td style={{ textAlign: "right" }}>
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
												<UserCheck size={14} /> Chuyển lớp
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
												<UserMinus size={14} /> Chuyển ra
											</button>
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
							<History size={36} className="cls-empty-icon" />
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
									<th style={{ width: "50px", textAlign: "center" }}>#</th>
									<th style={{ width: "240px" }}>Họ và tên</th>
									<th style={{ width: "180px" }}>Tên đăng nhập</th>
									<th style={{ width: "220px" }}>Liên hệ</th>
									<th style={{ width: "160px" }}>Ngày vào lớp</th>
									<th style={{ width: "160px" }}>Ngày rời lớp</th>
									<th>Thời gian tham gia</th>
								</tr>
							</thead>
							<tbody>
								{pastStudents.map(({ membership, student }, idx) => (
									<tr key={`${student.id}-${membership.joinedAt}`}>
										<td
											style={{
												textAlign: "center",
												fontWeight: 600,
												color: "#688272",
											}}
										>
											{idx + 1}
										</td>
										<td>
											<div className="cls-student-name-cell">
												<div className="cls-student-avatar is-history">
													{student.fullName.slice(-1)}
												</div>
												<div>
													<strong>{student.fullName}</strong>
													<small>Cựu học sinh</small>
												</div>
											</div>
										</td>
										<td>
											<code className="cls-username-pill">
												@{student.username}
											</code>
										</td>
										<td>
											<span className="cls-contact-text">
												{student.contact}
											</span>
										</td>
										<td>
											<span className="cls-date-text">
												{formatClassroomDate(membership.joinedAt)}
											</span>
										</td>
										<td>
											<span className="cls-date-text is-left">
												{formatClassroomDate(membership.leftAt)}
											</span>
										</td>
										<td>
											<span className="cls-duration-badge">
												<Clock size={12} />{" "}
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
