export default function ExampleButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="secondary" onClick={onClick}>
      Try an example
    </button>
  );
}
