export function DarkroomBackdrop() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10 bg-[#FFFFFF]"
      style={{
        backgroundImage: "linear-gradient(180deg, #FFFFFF 0%, #F7FAF8 55%, #F8F7F3 100%)",
      }}
    />
  );
}
