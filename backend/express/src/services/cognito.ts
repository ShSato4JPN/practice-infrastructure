// Cognito 認証ヘルパー。
//   - UserPool / Client の ID は名前から実行時に解決 (初期化スクリプトが動的に作成するため)
//   - サインアップ / ログイン / トークン検証を提供
//
// トークン検証は「JWT 署名検証」ではなく Cognito の GetUser API で行う。
// LocalStack でも安定して動作し、実装もシンプル (アクセストークンを渡すと本人確認できる)。
import {
  ListUserPoolsCommand,
  ListUserPoolClientsCommand,
  SignUpCommand,
  AdminConfirmSignUpCommand,
  InitiateAuthCommand,
  GetUserCommand,
} from "@aws-sdk/client-cognito-identity-provider";
import { cognito } from "./aws.js";
import { config } from "../config.js";

interface CognitoIds {
  userPoolId: string;
  clientId: string;
}
let cachedIds: CognitoIds | null = null;

// pool/client を名前で解決。リソース作成完了までリトライする。
export async function resolveCognitoIds(): Promise<CognitoIds> {
  if (cachedIds) return cachedIds;

  for (let attempt = 0; attempt < 15; attempt++) {
    try {
      const pools = await cognito.send(new ListUserPoolsCommand({ MaxResults: 60 }));
      const pool = pools.UserPools?.find((p) => p.Name === config.aws.cognitoPoolName);
      if (pool?.Id) {
        const clients = await cognito.send(
          new ListUserPoolClientsCommand({ UserPoolId: pool.Id, MaxResults: 60 }),
        );
        const client = clients.UserPoolClients?.find(
          (c) => c.ClientName === config.aws.cognitoClientName,
        );
        if (client?.ClientId) {
          cachedIds = { userPoolId: pool.Id, clientId: client.ClientId };
          return cachedIds;
        }
      }
    } catch {
      // まだ準備中 -> リトライ
    }
    await new Promise((r) => setTimeout(r, 2000));
  }
  throw new Error("Cognito user pool/client not found. 初期化スクリプトの完了を待っています。");
}

export async function signUp(username: string, password: string, email: string) {
  const { userPoolId, clientId } = await resolveCognitoIds();
  await cognito.send(
    new SignUpCommand({
      ClientId: clientId,
      Username: username,
      Password: password,
      UserAttributes: [{ Name: "email", Value: email }],
    }),
  );
  // 学習用途なのでメール確認をスキップして即座に有効化する
  await cognito.send(
    new AdminConfirmSignUpCommand({ UserPoolId: userPoolId, Username: username }),
  );
}

export async function login(username: string, password: string) {
  const { clientId } = await resolveCognitoIds();
  const out = await cognito.send(
    new InitiateAuthCommand({
      AuthFlow: "USER_PASSWORD_AUTH",
      ClientId: clientId,
      AuthParameters: { USERNAME: username, PASSWORD: password },
    }),
  );
  const r = out.AuthenticationResult;
  if (!r?.AccessToken) throw new Error("authentication failed");
  return {
    accessToken: r.AccessToken,
    idToken: r.IdToken,
    expiresIn: r.ExpiresIn,
    tokenType: r.TokenType,
  };
}

// アクセストークンを検証し、username と email を返す。無効なら例外。
export async function verifyToken(accessToken: string) {
  const out = await cognito.send(new GetUserCommand({ AccessToken: accessToken }));
  const email = out.UserAttributes?.find((a) => a.Name === "email")?.Value;
  return { username: out.Username!, email };
}
