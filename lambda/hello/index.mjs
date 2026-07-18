// 学習用のシンプルな Lambda 関数。
//   - 直接 Invoke された場合: 受け取った payload をそのまま echo
//   - API Gateway (AWS_PROXY) 経由の場合: HTTP レスポンス形式で返す
export const handler = async (event) => {
  const now = new Date().toISOString();

  // API Gateway プロキシ統合かどうかを大まかに判定
  const isHttp = event && (event.httpMethod || event.requestContext);

  const responseBody = {
    message: "Hello from Lambda on LocalStack!",
    receivedAt: now,
    event,
  };

  if (isHttp) {
    return {
      statusCode: 200,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(responseBody),
    };
  }

  // 直接 Invoke: オブジェクトをそのまま返す
  return responseBody;
};
