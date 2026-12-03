export function DarkroomBackdrop() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10 bg-[#0D0C0A]"
      style={{
        backgroundImage:
          "radial-gradient(circle at 80% 10%, rgba(201, 164, 97, 0.04), transparent 45%)",
      }}
    />
  );
}
