import Avatar from "@/components/Avatar";

export default function ChatIndex() {
  return (
    <div className="empty">
      <div className="empty-art" aria-hidden="true">
        <Avatar name="Sunday plans" size={56} square />
        <Avatar name="Book club" size={56} square />
        <Avatar name="Roommates" size={56} square />
      </div>
      <h2>Pick a chat</h2>
      <p className="muted">
        Choose a group from the list, or tap + to start a new one and invite people by username.
      </p>
    </div>
  );
}
