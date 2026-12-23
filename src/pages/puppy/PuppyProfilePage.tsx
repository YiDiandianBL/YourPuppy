import PageHeader from '@/components/common/PageHeader';
import AccountInfo from '@/components/profile/AccountInfo';
import PuppyBindingSection from '@/components/pairs/PuppyBindingSection';
import LoadingScreen from '@/components/common/LoadingScreen';
import { useAuth } from '@/contexts/auth-context';

export default function PuppyProfilePage() {
  const { user } = useAuth();

  return (
    <div className="space-y-5">
      <PageHeader title="我的" description="账户资料与绑定关系" />
      {user ? (
        <>
          <PuppyBindingSection user={user} />
          <AccountInfo user={user} />
        </>
      ) : (
        <LoadingScreen />
      )}
    </div>
  );
}
