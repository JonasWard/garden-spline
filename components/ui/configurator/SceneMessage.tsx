/** Short notice shown over the bottom left of the scene. */
export const SceneMessage: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <p
    role="status"
    className="fixed z-[80] left-4 bottom-20 m-0 max-w-[min(24rem,calc(100vw-6rem))] rounded-lg bg-[#1a1a1ae6] px-4 py-3 text-sm text-[#fbf0df]"
  >
    {children}
  </p>
);
