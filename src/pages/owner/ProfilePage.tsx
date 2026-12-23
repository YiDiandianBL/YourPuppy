import PageHeader from '@/components/common/PageHeader';
import AccountInfo from '@/components/profile/AccountInfo';
import LoadingScreen from '@/components/common/LoadingScreen';
import { useAuth } from '@/contexts/auth-context';

export default function OwnerProfilePage() {
  const { user } = useAuth();

  return (
    <div className="space-y-5">
      <PageHeader title="我的" description="账户资料与退出登录" />
      {user ? <AccountInfo user={user} /> : <LoadingScreen />}
    </div>
  );
}
