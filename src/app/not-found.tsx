import Link from "next/link";

export default function NotFound() {
  return (
    <section className="py-16">
      <h1 className="t-lg">Not found</h1>
      <p className="mt-4">
        That page doesn&apos;t exist.{" "}
        <Link href="/" className="underline underline-offset-4">
          Go to the overview
        </Link>
        .
      </p>
    </section>
  );
}
