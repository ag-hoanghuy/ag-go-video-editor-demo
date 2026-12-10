'use client';

import { App as AntApp, ConfigProvider, theme, unstableSetRender, type ThemeConfig } from 'antd';
import viVN from 'antd/locale/vi_VN';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';

// antd 5 mặc định dùng ReactDOM.render (đã bỏ ở React 19) cho hiệu ứng sóng và thông báo nổi.
unstableSetRender((node, container) => {
  const root = createRoot(container);
  root.render(node);
  return async () => root.unmount();
});

// Màu chính, bo góc và font giống ag-go-web; nền tối theo cách sắp xếp màu của CapCut web.
const editorTheme: ThemeConfig = {
  algorithm: theme.darkAlgorithm,
  cssVar: true,
  hashed: false,
  token: {
    colorPrimary: '#1677ff',
    borderRadius: 8,
    fontFamily:
      "Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
    colorBgBase: '#0e0e11',
    colorBgContainer: '#242529',
    colorBgElevated: '#242529',
    colorBorder: '#313338',
    colorBorderSecondary: '#2b2b2e',
  },
};

export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <ConfigProvider locale={viVN} theme={editorTheme}>
      <AntApp className="app-root">{children}</AntApp>
    </ConfigProvider>
  );
}
